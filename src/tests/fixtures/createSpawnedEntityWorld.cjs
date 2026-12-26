"use strict";
const fs=require("node:fs/promises"),path=require("node:path");
const fixture=require("../helpers/movementFixture.cjs");
const WorldPackage=require("../../scripts/TardQuestWorldPackage.js");
const sigilScripts={
    common:{source:`function hatch
scope child to map visit
scope defeats to map visit
    set hatchY to y + 1
    spawn entity "vampire" at cell x hatchY facing south into child
    if child exists then
        set steps to defeats + 1
        set entity movement allowance child steps
        print "{{ name }} spawned a Vampire with {{ steps }} steps."
    end
end`},
    events:{
        mapLoad:{source:`scope initialized to map visit
scope defeats to map visit
scope countdown to map visit
scope child to map visit
if initialized is false then
    set initialized to true
    set defeats to 0
    set countdown to 0
    set child to false
    call hatch
end`},
        act:{source:`scope child to map visit
scope countdown to map visit
if child is false then
    if countdown is greater than 0 then
        decrement countdown by 1
    else
        call hatch
    end
end`},
        childEnded:{source:`scope child to map visit
scope defeats to map visit
scope countdown to map visit
set lastReason to event lifecycleReason
if event child is child then
    set child to false
    if event lifecycleReason is "defeated" then
        increment defeats by 1
        set countdown to 2
        print "{{ name }} counts defeat {{ defeats }}."
    end
end`},
        touch:{source:`scope child to map visit
defeat entity child`},
    },
};
async function createWorld(){
    const {world}=fixture();world.clear();world.name="Sigil and Vampire lifecycle laboratory";
    world.id = "world_spawned_entity_lifecycle_laboratory";
    world.description="Two independent Sigils spawn visit-local Vampires. Defeat one in battle or touch its Sigil to simulate a victory. Wait two full action opportunities; the next Act respawns it with one extra step. Leaving and returning resets each Sigil. Save/load preserves the current visit and countdown.";
    const region=world.createRegion("Spawner laboratory"),map=world.createMap(region.id,"Two Sigils",15,13),other=world.createMap(region.id,"Quiet room",9,9);
    map.setEntrance(7,10,0);other.setEntrance(4,5,0);
    world.setPartyMemberDefinition({id:"hero",name:"Observer",baseStats:{maxHp:150,strength:35,speed:20},traits:{sightRange:12,sightSensitivity:1,isPlayerCharacter:true,canUse:true}});
    world.playerPartyMemberDefinitionId="hero";
    world.setPartyMemberDefinition({id:"vampire_member",name:"Vampire",baseStats:{maxHp:20,strength:2,speed:1},traits:{sightRange:12,sightSensitivity:1}});
    world.setPartyConfigurationDefinition({id:"vampire_party",name:"Vampire party",variants:[{id:"one",name:"One Vampire",members:[{slotId:"leader",definitionId:"vampire_member",overrides:{}}]}]});
    world.setEntityDefinition({id:"vampire",name:"Vampire",mapCharacter:"V",spawnLifetime:"visit",movementAllowance:1,partyConfigurationId:"vampire_party",scripts:{events:{movePlan:{source:"return @player"},touch:{source:"start battle"}}}});
    world.setEntityDefinition({id:"sigil",name:"Sigil",mapCharacter:"S",scripts:sigilScripts});
    map.addEntityPlacement("sigil",3,2,{id:"sigil_west",properties:{name:"West Sigil"}});
    map.addEntityPlacement("sigil",11,2,{id:"sigil_east",properties:{name:"East Sigil"}});
    // Ordinary authored travel proves that this is visit state, not a map-ID counter.
    world.setEntityDefinition({id:"leave",name:"Quiet room entrance",mapCharacter:"E",scripts:{events:{touch:{source:'teleport to map "Quiet room"'}}}});
    world.setEntityDefinition({id:"return",name:"Return to the Sigils",mapCharacter:"R",scripts:{events:{touch:{source:'teleport to map "Two Sigils"'}}}});
    map.addEntityPlacement("leave",7,11,{id:"exit_to_quiet"});other.addEntityPlacement("return",4,6,{id:"return_to_sigils"});
    if (!world.getPartyConfigurationDefinition("vampire_party") || !world.getEntityDefinition("vampire")) throw new Error("Laboratory party/creature definitions were rejected.");
    const data=world.toData();if(!world.fromData(data))throw new Error("Invalid spawner laboratory World");
    for(const entry of world.getScriptOwners()){
        const result=world.getScriptProgram(entry.owner);if(result.diagnostics.length)throw new Error(JSON.stringify(result.diagnostics));
    }
    return data;
}
module.exports={createWorld,sigilScripts};
if(require.main===module)createWorld().then(async data=>{
    const blob=await WorldPackage.create(data,{zip:{date:new Date(0)}});
    await fs.writeFile(path.resolve(__dirname,"../../examples/spawned-entity-lifecycle.tqworld"),Buffer.from(await blob.arrayBuffer()));
}).catch(error=>{console.error(error);process.exitCode=1;});
