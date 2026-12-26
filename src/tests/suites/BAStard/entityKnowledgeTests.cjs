"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
const cell = (entity, x, y) => entity.knowledge.cells[y * entity.knowledge.width + x];
const sighted = entity => Object.assign(entity, {sightRange: 20, sightSensitivity: 1, fieldOfView: 360});

test("blind NPC contacts an unexpected wall, reports knowledge before reaction, and reroutes", () => {
    const g = fixture({allowance: 6, events: {movementBlocked: 'set learned to event knowledgeChanged'}});
    assert.equal(cell(g.entity, 4, 2), 1);
    g.map.setCell(4, 2, "wall");
    assert.equal(cell(g.entity, 4, 2), 1, "mutation does not update private memory");
    const results = g.map.moveEntities();
    assert.equal(results[0].kind, "moved");
    assert.equal(results[1].kind, "blocked");
    assert.equal(results[1].knowledgeChanged, true);
    assert.equal(cell(g.entity, 4, 2), 2);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.learned, true);
    assert.ok(results.slice(2).some(result => result.kind === "moved"));
    assert.ok(results.every(result => result.kind === "blocked" || result.attempted?.x !== 4 || result.attempted?.y !== 2));
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("sighted NPC learns terrain before planning without a contact failure", () => {
    const g = fixture({allowance: 3}); sighted(g.entity);
    g.map.setCell(4, 2, "wall");
    const results = g.map.moveEntities();
    assert.equal(cell(g.entity, 4, 2), 2);
    assert.ok(!results.some(result => result.kind === "blocked"));
    assert.notEqual(g.entity.y, 2);
});

test("unseen destroyed wall stays remembered until a clear observation", () => {
    const g = fixture();
    g.map.setCell(5, 2, "wall");
    g.entity.knowledge = new g.GameMap.Knowledge(g.map, g.entity);
    g.map.setCell(5, 2, "floor");
    g.bridge.updateSightPerception(0, {force:true});
    assert.equal(cell(g.entity, 5, 2), 2);
    sighted(g.entity); g.bridge.updateSightPerception(0, {force:true});
    assert.equal(cell(g.entity, 5, 2), 1);
});

test("knowledge respects field of view, opaque occlusion and fog", () => {
    const g = fixture(); Object.assign(g.entity, {sightRange:20, sightSensitivity:1, fieldOfView:90, direction:1});
    g.entity.knowledge = new g.GameMap.Knowledge(g.map, g.entity, {mode:"none"});
    g.map.setCell(4, 2, "wall"); g.map.updateCell(3, 2, {fogDensity:10});
    g.entity.knowledge.observeSight(g.map, g.entity);
    assert.equal(cell(g.entity, 4, 2), 0);
    assert.equal(cell(g.entity, 1, 2), 0);
    g.map.updateCell(3, 2, {fogDensity:0});
    g.entity.knowledge.observeSight(g.map, g.entity);
    assert.equal(cell(g.entity, 4, 2), 2);
    assert.equal(cell(g.entity, 5, 2), 0);
});

test("unknown avoid cannot fall back to actual geometry; attempt explores by contact", () => {
    const avoid = fixture({definition:{startingKnowledge:{mode:"none", unknown:"avoid"}}});
    assert.equal(avoid.map.moveEntities()[0].attempted, null);
    assert.equal(avoid.entity.x, 2);
    const attempt = fixture({definition:{startingKnowledge:{mode:"none", unknown:"attempt"}}});
    assert.equal(attempt.map.moveEntities()[0].kind, "moved");
    assert.equal(cell(attempt.entity, 3, 2), 1);
    assert.equal(cell(attempt.entity, 5, 2), 0);
});

test("local and authored snapshots use bounded terrain records and placement override", () => {
    const g = fixture({definition:{startingKnowledge:{mode:"local", radius:1}},
        placement:{properties:{startingKnowledge:{mode:"authored", cells:[{x:3,y:2,blocked:false},{x:4,y:2,blocked:true}]}}}});
    assert.equal(cell(g.entity, 3, 2), 1); assert.equal(cell(g.entity, 4, 2), 2); assert.equal(cell(g.entity, 2, 3), 0);
    const local = new g.GameMap.Knowledge(g.map, g.entity, {mode:"local",radius:1});
    assert.equal(local.cells[2 * g.map.width + 3], 1); assert.equal(local.cells[2 * g.map.width + 4], 0);
    assert.equal(g.world.fromData(g.world.toData()), true);
    assert.equal(g.world.maps[0].entityPlacements[0].properties.startingKnowledge.mode, "authored");
});

test("temporary occupancy consumes a step without teaching a permanent wall", () => {
    const g = fixture({allowance:2});
    const blocker = g.MapEntityBuilder("blocker"); blocker.onTouch = () => {};
    g.map.addEntity(blocker, 4, 2, 0);
    const results = g.map.moveEntities().filter(result => result.actorId === "walker");
    assert.equal(results[1].obstruction, "entity"); assert.equal(results[1].knowledgeChanged, false);
    assert.equal(cell(g.entity, 4, 2), 1);
    blocker.isActive = false; g.map.moveEntities(); assert.ok(g.entity.x >= 4);
});

test("generic terrain sight and creation snapshots never copy hidden hazards", () => {
    const g = fixture(); sighted(g.entity);
    const trap = g.MapEntityBuilder("hidden-trap"); trap.tags = ["trap", "hidden"];
    g.map.addEntity(trap, 4, 2, 0);
    g.entity.knowledge.observeSight(g.map, g.entity);
    assert.equal(g.entity.knowledge.hazards.size, 0);
    assert.equal(g.entity.knowledge.observe({source:"sight",x:4,y:2,blocked:false,hazard:"trap"}), false);
    assert.equal(g.entity.knowledge.hazards.size, 0);
    assert.equal(g.entity.knowledge.observe({source:"contact",x:4,y:2,hazard:"trap"}), true);
    assert.equal(g.entity.knowledge.hazards.get("4,2"), "trap");
});

test("sound updates only a bounded point of interest without revealing geometry", () => {
    const g = fixture({definition:{startingKnowledge:{mode:"none"}}});
    const before = Array.from(g.entity.knowledge.cells).join("");
    for (let x = 1; x < g.map.width - 1; x++) g.entity.knowledge.observe({source:"sound",x,y:5,blocked:false});
    assert.equal(Array.from(g.entity.knowledge.cells).join(""), before);
    assert.ok(g.entity.knowledge.points.includes("4,5"));
    const revision = g.entity.knowledge.revision;
    assert.equal(g.entity.knowledge.observe({source:"sound",x:4,y:5}), false);
    assert.equal(g.entity.knowledge.revision, revision);
});

test("knowledge is personal; save restores stale terrain, hazards and revision without new hidden facts", () => {
    const g = fixture();
    const other = new g.GameMap.Knowledge(g.map, g.entity);
    g.entity.knowledge.observe({source:"contact",x:4,y:2,blocked:true,hazard:"trap"});
    assert.equal(other.cells[2*g.map.width+4], 1);
    const save = g.bridge.exportGameplayState(), before = JSON.stringify(g.entity.knowledge.snapshot());
    g.map.setCell(7, 2, "wall");
    g.entity.knowledge.observe({source:"contact",x:7,y:2,blocked:true});
    g.bridge.restoreGameplayState(save);
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()), before);
    assert.equal(cell(g.entity, 7, 2), 1);
    assert.equal(g.entity.knowledge.hazards.get("4,2"), "trap");
});

test("saved memory rejects corrupt sizes, revisions, cells and observation bounds before restoring", () => {
    const g = fixture();
    for (const patch of [{revision:-1}, {width:999999}, {width:g.map.width+1,cells:"1".repeat((g.map.width+1)*g.map.height)},
        {cells:"9".repeat(g.map.width*g.map.height)}, {hazards:[["999,999","trap"]]}, {points:["-1,2"]}, {lastBlocked:{x:999,y:2,obstruction:"terrain"}}]) {
        const save = g.bridge.exportGameplayState(); Object.assign(save.entities.find(record=>record.state.knowledge).state.knowledge,patch);
        assert.throws(()=>g.bridge.restoreGameplayState(save), /knowledge/i);
    }
});

test("schema rejects invalid knowledge policies and duplicate authored coordinates", () => {
    const g = fixture();
    for (const startingKnowledge of [{mode:"omniscient"},{unknown:"actual"},{radius:-1},{mode:"authored",cells:[{x:1,y:1,blocked:false},{x:1,y:1,blocked:true}]}]) {
        assert.equal(g.world.setEntityDefinition({id:"bad",startingKnowledge}),false);
        assert.equal(g.map.addEntityPlacement("walker",3,3,{properties:{startingKnowledge}}),null);
        assert.equal(g.map.updateEntityPlacement("walker",{properties:{startingKnowledge}}),false);
    }
});

test("belief path excludes intermediate occupancy and is deterministic", () => {
    const g = fixture();
    const path = g.map.findBelievedPath(g.entity,[2,2],[6,2],[{x:4,y:2}]);
    assert.ok(path); assert.ok(!path.some(([x,y])=>x===4&&y===2));
    assert.equal(JSON.stringify(g.map.findBelievedPath(g.entity,[2,2],[6,2],[{x:4,y:2}])),JSON.stringify(path));
});

test("packaged acceptance World runs the same authored blind and sighted navigation", async () => {
    const fs = require("node:fs"), path = require("node:path"), WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
    const opened = await WorldPackage.open(new Blob([fs.readFileSync(path.resolve(__dirname,"../../../examples/movement-knowledge.tqworld"))]));
    try {
        const g = fixture(); assert.equal(g.world.fromData(opened.worldData),true);
        const map = g.world.maps[0]; map.addEntity(g.player,2,9,0);
        g.bridge.apply(g.world,map,g.player,false);
        const blind = map.entities.find(entity=>entity.placementId === "blind"), sightedEntity = map.entities.find(entity=>entity.placementId === "sighted");
        assert.equal(map.getCell(5,2).isWall,true);
        assert.equal(cell(blind,5,2),1); assert.equal(cell(sightedEntity,5,6),2);
        let results = [];
        for (let n = 0; n < 8; n++) results.push(...map.moveEntities());
        assert.ok(results.some(result=>result.actorId === "blind" && result.obstruction === "terrain" && result.knowledgeChanged));
        assert.ok(!results.some(result=>result.actorId === "sighted" && result.obstruction === "terrain"));
        assert.equal(cell(blind,9,2),2,"unseen opened wall stays in blind memory");
        assert.equal(cell(sightedEntity,9,6),1,"sighted observer learns the open passage");
        assert.ok(!g.output.some(entry=>entry.level === "error"),JSON.stringify(g.output));
    } finally {opened.assetStore.close();}
});

test("spawned actors capture fresh personal snapshots; saves and fresh sessions preserve the intended lifetime", () => {
    const g = fixture({events:{touch:"spawn entity \"walker\" at cell 7 4 facing east into child"}});
    g.map.setCell(5,4,"wall");
    g.entity.onTouch(g.map,g.player);
    const child = g.map.entities.find(entity=>entity.runtimeEntityId);
    assert.ok(child?.knowledge); assert.equal(cell(child,5,4),2); assert.equal(cell(g.entity,5,4),1);
    child.knowledge.observe({source:"contact",x:8,y:4,blocked:true});
    assert.equal(cell(g.entity,8,4),1);
    const saved = g.bridge.exportGameplayState(), expected = JSON.stringify(child.knowledge.snapshot());
    g.bridge.restoreGameplayState(saved);
    const restored = g.map.entities.find(entity=>entity.runtimeEntityId === child.runtimeEntityId);
    assert.equal(JSON.stringify(restored.knowledge.snapshot()),expected);
    g.bridge.apply(g.world,g.map,g.player,false);
    const fresh = g.map.entities.find(entity=>entity.placementId === "walker");
    assert.equal(cell(fresh,5,4),2,"fresh sessions reinitialize from current terrain rather than another actor's saved memory");
});


test("out-of-map contact remains bounded and can be saved", () => {
    const g = fixture();
    assert.equal(g.entity.knowledge.movement(g.map,{kind:"blocked",attempted:{x:-1,y:2},obstruction:"terrain"},g.entity),false);
    assert.equal(g.entity.knowledge.lastBlocked,null);
    assert.ok(g.GameMap.Knowledge.restore(g.entity.knowledge.snapshot(),g.map));
});


test("blind actors do not discover adjacent occupancy until physically attempting it", () => {
    const g = fixture();
    const blocker = g.MapEntityBuilder("blocker"); blocker.onTouch = () => {}; g.map.addEntity(blocker,3,2,0);
    const result = g.map.moveEntities().find(result => result.actorId === "walker");
    assert.equal(result.kind,"blocked"); assert.equal(result.attempted.x,3); assert.equal(result.obstruction,"entity");
    assert.equal(cell(g.entity,3,2),1);
    g.entity.knowledge.revision = Number.MAX_SAFE_INTEGER;
    g.entity.knowledge.observe({source:"contact",x:4,y:2,blocked:true});
    assert.equal(g.entity.knowledge.revision,0,"bounded revision rollover still invalidates cached routes");
});


test("audible emissions feed memory even without an authored Hear handler", () => {
    const g = fixture({hearing:true,definition:{startingKnowledge:{mode:"none",unknown:"attempt"}}});
    g.entity.hearingRange=20; g.entity.hearingSensitivity=1; g.player.hearingRange=0;
    assert.equal(g.world.setSoundEffectDefinition({id:"step",name:"Step",src:"missing.wav",spatial:{propagationMode:"direct",baseAmplitude:1,distanceLoss:0.01,wallTransmission:1}}),true);
    const before=Array.from(g.entity.knowledge.cells).join("");
    assert.equal(g.bridge.emitSoundAt("step",5,2),true);
    assert.ok(g.entity.knowledge.points.includes("5,2"));
    assert.equal(Array.from(g.entity.knowledge.cells).join(""),before);
    assert.ok(!g.output.some(entry=>entry.level === "error"),JSON.stringify(g.output));
});
