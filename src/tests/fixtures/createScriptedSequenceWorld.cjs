"use strict";
const fs=require("node:fs/promises"),path=require("node:path");
const fixture=require("../helpers/movementFixture.cjs"),WorldPackage=require("../../scripts/TardQuestWorldPackage.js");
const {markerScripts}=require("./realtimeScripts.cjs");
const sequenceSource=`lock sequence input
set started to true
track player facing toward @courier every 80 milliseconds within 10 seconds into tracking
start moving @courier toward @player every 80 milliseconds within 10 seconds into approach
wait for task approach into approachOutcome
cancel sequence task tracking
if approachOutcome is "arrived" then
    play viewport overlay cue "signal" "impact" into cueOutcome
end
track player facing toward @courier every 80 milliseconds within 10 seconds into tracking
start moving @courier toward waypoint "courier-exit" every 80 milliseconds within 10 seconds into escaping
wait for task escaping into escapeOutcome
cancel sequence task tracking
remove @courier
set sceneDone to true
print "Sequence finished: {{ approachOutcome }}, {{ cueOutcome }}, {{ escapeOutcome }}."`;
async function createWorld(){
    const {world}=fixture();world.clear();world.name="Scripted sequence laboratory";
    world.id = "world_scripted_sequence_laboratory";
    world.description="A courier approaches using ordinary pathfinding while the player turns to track it. A short viewport signal waits for its impact cue, then the courier escapes to a named waypoint and is removed. Controls return automatically. The separate real-time marker keeps moving. No inventory state is changed.";
    const region=world.createRegion("Sequence laboratory"),map=world.createMap(region.id,"Courier presentation",15,13);
    map.setEntrance(6,7,3);map.setWaypoint({id:"courier-exit",name:"Courier exit",x:11,y:8});
    map.setRoute({id:"exit-route",name:"Exit destination",waypointIds:["courier-exit"]});
    world.setPartyMemberDefinition({id:"viewer",name:"Observer",baseStats:{maxHp:100},traits:{sightRange:12,sightSensitivity:1,isPlayerCharacter:true,canUse:true}});
    world.playerPartyMemberDefinitionId="viewer";
    const video=await fs.readFile(path.resolve(__dirname,"../../assets/viewport-overlays/rat-chomp.webm"));
    world.setViewportOverlayDefinition({id:"signal",name:"Presentation signal",src:`data:video/webm;base64,${video.toString("base64")}`,
        cues:[{event:"impact",startMs:100}]});
    world.setEntityDefinition({id:"courier",name:"Courier",mapCharacter:"C",movementAllowance:0,
        startingKnowledge:{mode:"snapshot",unknown:"avoid"},scripts:{events:{movePlan:{source:"return false"}}}});
    world.setEntityDefinition({id:"director",name:"Sequence controller",mapCharacter:"S",scripts:{events:{
        mapLoad:{source:'if visit variable started is false then set visit variable started to true trigger "sequence" end'},
        sequence:{source:sequenceSource},
    }}});
    world.setEntityDefinition({id:"marker",name:"Realtime marker",mapCharacter:"M",movementAllowance:1,
        realtimeMovement:{intervalMs:500},scripts:markerScripts});
    map.addEntityPlacement("courier",2,2,{id:"courier",direction:2});
    map.addEntityPlacement("director",1,10,{id:"director"});
    map.addEntityPlacement("marker",2,10,{id:"marker",direction:1});
    const data=world.toData();if(!world.fromData(data))throw new Error("Invalid sequence laboratory World");
    for(const entry of world.getScriptOwners()){
        const result=world.getScriptProgram(entry.owner);if(result.diagnostics.length)throw new Error(JSON.stringify(result.diagnostics));
    }
    return data;
}
module.exports={createWorld,sequenceSource};
if(require.main===module)createWorld().then(async data=>{
    const blob=await WorldPackage.create(data,{zip:{date:new Date(0)}});
    await fs.writeFile(path.resolve(__dirname,"../../examples/scripted-sequences.tqworld"),Buffer.from(await blob.arrayBuffer()));
}).catch(error=>{console.error(error);process.exitCode=1;});
