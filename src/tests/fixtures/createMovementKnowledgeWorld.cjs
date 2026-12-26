"use strict";
// Rebuild the authored Phase C acceptance World without application/network APIs.
const fs = require("node:fs/promises"), path = require("node:path");
const fixture = require("../helpers/movementFixture.cjs");
const WorldPackage = require("../../scripts/TardQuestWorldPackage.js");
async function createWorld() {
    const {world} = fixture(); world.clear();
    world.id = "world_movement_knowledge_laboratory";
    world.name = "Movement memory laboratory";
    world.description = "Two navigators remember terrain. Map Load builds a new wall and opens an old wall in each lane. Wait to compare contact learning with sight. The upper navigator is blind; the lower navigator can see. No combat or extra gameplay-clock ticks.";
    const region = world.createRegion("Knowledge laboratory"), map = world.createMap(region.id, "Remembered corridors", 15, 11);
    map.setEntrance(2, 9, 0);
    for (let x = 1; x < 13; x++) { map.setCell(x, 4, "wall"); map.setCell(x, 8, "wall"); }
    map.setCell(9, 2, "wall"); map.setCell(9, 6, "wall");
    map.setWaypoint({id:"blind_start",name:"Blind navigator start",x:2,y:2});
    map.setWaypoint({id:"blind_goal",name:"Blind navigator destination",x:12,y:2});
    map.setWaypoint({id:"sighted_start",name:"Sighted navigator start",x:2,y:6});
    map.setWaypoint({id:"sighted_goal",name:"Sighted navigator destination",x:12,y:6});
    map.setRoute({id:"blind_route",name:"Blind remembered corridor",waypointIds:["blind_goal","blind_start"]});
    map.setRoute({id:"sighted_route",name:"Sighted remembered corridor",waypointIds:["sighted_goal","sighted_start"]});
    // Each NPC captures its snapshot before Map Load changes the actual terrain.
    map.scripts.events.mapLoad = {source: 'begin terrain batch\nset cell terrain 5 2 "wall"\nset cell terrain 5 6 "wall"\nset cell terrain 9 2 "floor"\nset cell terrain 9 6 "floor"\ncommit terrain batch'};
    world.setPartyMemberDefinition({id:"viewer",name:"Observer",baseStats:{maxHp:100,strength:10,speed:10},traits:{sightRange:10,sightSensitivity:1,isPlayerCharacter:true,canUse:true}});
    world.playerPartyMemberDefinitionId = "viewer";
    for (const [id, y, sightRange] of [["blind",2,0],["sighted",6,12]]) {
        world.setPartyMemberDefinition({id:`${id}_navigator`,name:`${id} navigator`,baseStats:{maxHp:100,strength:1,speed:1},traits:{sightRange,sightSensitivity:1,fieldOfView:360}});
        world.setEntityDefinition({id,name:`${id === "blind" ? "Blind" : "Sighted"} navigator`,mapCharacter:id === "blind" ? "B" : "S",movementAllowance:2,
            startingKnowledge:{mode:"snapshot",unknown:"avoid"},scripts:{events:{
                movePlan:{source:`return route waypoint "${id}_route" stopIndex`},
                destinationReached:{source:'if stopIndex is 0 then\nset stopIndex to 1\nelse\nset stopIndex to 0\nend'},
                movementBlocked:{source:'increment contacts by 1\nset learnedOnContact to event knowledgeChanged'},
            }}});
        map.addEntityPlacement(id,2,y,{id,direction:1,variables:{stopIndex:0,contacts:0},overrideParty:true,party:[{id:`${id}_leader`,definitionId:`${id}_navigator`,overrides:{}}]});
    }
    const data = world.toData();
    if (!world.fromData(data)) throw new Error("Laboratory World failed validation.");
    return data;
}
module.exports = createWorld;
if (require.main === module) createWorld().then(async data => {
    const blob = await WorldPackage.create(data,{zip:{date:new Date(0)}});
    await fs.writeFile(path.resolve(__dirname,"../../examples/movement-knowledge.tqworld"),Buffer.from(await blob.arrayBuffer()));
}).catch(error=>{console.error(error);process.exitCode=1;});
