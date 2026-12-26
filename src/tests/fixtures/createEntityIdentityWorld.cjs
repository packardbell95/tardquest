"use strict";
const fs=require("node:fs/promises"),path=require("node:path"),fixture=require("../helpers/movementFixture.cjs");
const WorldPackage=require("../../scripts/TardQuestWorldPackage.js");
const begin=`if complete then return end
spawn entity "courier" at cell 6 5 facing east into original
set anonymous to script id of original is false
set script id of original to "messenger" into named
spawn entity "courier" at cell 7 5 facing east into replacement
set script id of replacement to "messenger" into duplicate
set originalHeldName to @messenger is original
remove original
trigger "verify"`;
const verify=`set script id of replacement to "messenger" into reused
set oldReferenceInvalid to not exists original
set currentIsReplacement to @messenger is replacement
set script id of replacement to "courier" into renamed
set priorNameFreed to @messenger is false
set currentNameWorks to @courier is replacement
set localMerchant to entity name @merchant
set complete to true
print "Anonymous: {{ anonymous }}; named: {{ named }}; duplicate accepted: {{ duplicate }}; reused: {{ reused }}; stale invalid: {{ oldReferenceInvalid }}; renamed: {{ renamed }}; merchant: {{ localMerchant }}."`;
async function createWorld(){
    const {world}=fixture();world.clear();world.name="Entity identity laboratory";
    world.id = "world_entity_identity_laboratory";
    world.description="Touch the Namer to spawn anonymous couriers, test duplicate naming, retire one, reuse its name and rename its replacement. The old handle stays invalid. Market and Annex each have a distinct @merchant. Travel between them or save/reload to check map-local names and persistent runtime identity.";
    const region=world.createRegion("Identity laboratory"),market=world.createMap(region.id,"Market",13,11),annex=world.createMap(region.id,"Annex",13,11);
    market.setEntrance(4,7,0);annex.setEntrance(4,7,0);
    world.setPartyMemberDefinition({id:"viewer",name:"Viewer",baseStats:{maxHp:100},traits:{sightRange:12,sightSensitivity:1,isPlayerCharacter:true,canUse:true}});
    world.playerPartyMemberDefinitionId="viewer";
    world.setEntityDefinition({id:"merchant",name:"Merchant",mapCharacter:"M",tags:["merchant"],scripts:{events:{touch:{source:'print "{{ name }} is this map\'s merchant."'}}}});
    world.setEntityDefinition({id:"courier",name:"Courier",mapCharacter:"C",tags:["courier"],spawnLifetime:"session",scripts:{events:{remove:{source:'return true'},flash:{source:'increment flashes'}}}});
    world.setEntityDefinition({id:"namer",name:"Namer",mapCharacter:"N",scripts:{events:{touch:{source:begin},verify:{source:verify}}}});
    market.addEntityPlacement("namer",4,5,{id:"namer"});
    market.addEntityPlacement("merchant",8,7,{id:"merchant",properties:{name:"Market merchant"}});
    annex.addEntityPlacement("merchant",8,7,{id:"merchant",properties:{name:"Annex merchant"}});
    for(const [map,target] of [[market,"Annex"],[annex,"Market"]]){
        const id=`gate_${target}`;world.setEntityDefinition({id,name:`To ${target}`,mapCharacter:"E",scripts:{events:{touch:{source:`teleport to map "${target}"`}}}});
        map.addEntityPlacement(id,4,8,{id});
    }
    const data=world.toData();if(!world.fromData(data))throw new Error("Invalid identity laboratory");
    for(const entry of world.getScriptOwners()){const result=world.getScriptProgram(entry.owner);if(result.diagnostics.length)throw new Error(JSON.stringify(result.diagnostics));}
    return data;
}
module.exports={createWorld,begin,verify};
if(require.main===module)createWorld().then(async data=>{
    const blob=await WorldPackage.create(data,{zip:{date:new Date(0)}});
    await fs.writeFile(path.resolve(__dirname,"../../examples/entity-identities.tqworld"),Buffer.from(await blob.arrayBuffer()));
}).catch(error=>{console.error(error);process.exitCode=1;});
