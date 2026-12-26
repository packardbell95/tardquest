"use strict";
const fs = require("node:fs/promises"), path = require("node:path");
const fixture = require("../helpers/movementFixture.cjs");
const WorldPackage = require("../../scripts/TardQuestWorldPackage.js");
const measure = `if not tagged with "observer" then return false end
set knownDirect to closest direct entity tagged with "enemy"
set unknownDirect to closest direct absolute entity tagged with "enemy"
set actualRoute to closest absolute entity tagged with "enemy"
set currentSight to closest visible entity tagged with "enemy"
set longestRoute to farthest absolute entity tagged with "enemy"
set directName to entity name knownDirect
set absoluteName to entity name unknownDirect
set routeName to entity name actualRoute
set visibleName to entity name currentSight
set farthestName to entity name longestRoute
print "Known direct: {{ directName }}; absolute direct: {{ absoluteName }}; actual path: {{ routeName }}; visible: {{ visibleName }}; farthest path: {{ farthestName }}."`;
async function createWorld() {
    const { world } = fixture(); world.clear();
    world.id = "world_entity_lookup_laboratory";
    world.name = "Entity lookup laboratory";
    world.description = "Touch the Observer to compare four different selections in one maze. Unknown Near is isolated in an unknown cell. Known Direct is nearby behind the long eastern wall. Known Path is behind the short western wall. Visible Far is in the clear northern corridor. Ranked queries never teach terrain; unranked tagged lookup remains map-wide.";
    const region = world.createRegion("Lookup laboratory"), map = world.createMap(region.id, "Four choices", 15, 11);
    map.setEntrance(4, 3, 2);
    for (let y = 1; y <= 8; ++y) map.setCell(5, y, "wall");
    for (const [x,y] of [[3,5],[4,6],[4,8],[3,7]]) map.setCell(x,y,"wall");
    world.setPartyMemberDefinition({ id:"viewer", name:"Viewer", baseStats:{maxHp:100}, traits:{sightRange:12,sightSensitivity:1,isPlayerCharacter:true,canUse:true} });
    world.playerPartyMemberDefinitionId = "viewer";
    world.setPartyMemberDefinition({ id:"eyes", name:"Observer", baseStats:{maxHp:100}, traits:{sightRange:30,sightSensitivity:1,fieldOfView:360} });
    for (const [id,x,y] of [["unknownNear",4,7],["knownDirect",6,5],["knownPath",2,5],["visibleFar",4,1]]) {
        world.setEntityDefinition({ id, name:id, mapCharacter:"E", tags:["enemy"] });
        map.addEntityPlacement(id,x,y,{id});
    }
    const cells=[];
    for(let y=0;y<map.height;++y)for(let x=0;x<map.width;++x) {
        if(x===4 && y===7) continue;
        cells.push({x,y,blocked:map.getCell(x,y).isWall});
    }
    world.setEntityDefinition({ id:"observer", name:"Observer", mapCharacter:"O", movementAllowance:0, tags:["observer"],
        startingKnowledge:{mode:"authored",unknown:"avoid",cells}, scripts:{events:{
            touch:{source:'trigger "measure"'},measure:{source:measure},
        }} });
    map.addEntityPlacement("observer",4,5,{id:"observer",direction:0,overrideParty:true,
        party:[{id:"eyes",definitionId:"eyes",overrides:{}}]});
    const data=world.toData();
    if(!world.fromData(data))throw new Error("Invalid entity lookup laboratory");
    for(const entry of world.getScriptOwners()) {
        const result=world.getScriptProgram(entry.owner);
        if(result.diagnostics.length)throw new Error(JSON.stringify(result.diagnostics));
    }
    return data;
}
module.exports={createWorld,measure};
if(require.main===module)createWorld().then(async data=>{
    const blob=await WorldPackage.create(data,{zip:{date:new Date(0)}});
    await fs.writeFile(path.resolve(__dirname,"../../examples/entity-lookups.tqworld"),Buffer.from(await blob.arrayBuffer()));
}).catch(error=>{console.error(error);process.exitCode=1;});
