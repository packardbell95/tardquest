"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const BAStard=require("../../../scripts/engine/Scripting/BAStard.js"),Package=require("../../../scripts/TardQuestWorldPackage.js");
const fixture=require("../../helpers/movementFixture.cjs"),sources=require("../../fixtures/archiveWorldScripts.json");
const root=path.resolve(__dirname,"../../..");
const retired=["entity has tag","entity with tag","trigger entity event","trigger entities at event"];
function assertModern(source,label){
    const tokens=BAStard.tokenize(source);
    for(const phrase of retired){const words=phrase.split(" ");
        assert.ok(!tokens.some((token,index)=>words.every((word,offset)=>tokens[index+offset]?.kind==="word"&&tokens[index+offset].value.toLowerCase()===word)),`${label}: ${phrase}`);
    }
    const words = tokens.map(token => token.kind === "word" ? token.value.toLowerCase() : null);
    for (let index = 0; index < tokens.length; ++index) {
        if (words[index] === "toward" && words[index + 1] === "entity")
            assert.equal(words[index + 2], "every", `${label}: retired toward entity prefix`);
        if (words[index] === "play" && words[index + 1] === "viewport" && words[index + 2] === "overlay") {
            const cue = words[index + 3] === "cue";
            const argumentsStart = index + (cue ? 4 : 3);
            assert.notEqual(words[argumentsStart + (cue ? 2 : 1)], "ending", `${label}: retired overlay result`);
        }
        if (tokens[index].kind === "string")
            assert.ok(!tokens[index].parts.some(part => part === "targetUnavailable"), `${label}: retired movement outcome`);
    }
}

test("retired helper spellings and their temporary editor metadata are removed",()=>{
    for(const id of ["entityWithTag","entityHasTag","sendEntityEvent","sendEntitiesAtEvent","spawnEntityAtWaypoint","startWaypointMovement","startLocationMovement","startEntityMovement"])
        assert.equal(BAStard.helperRegistry.get(id),undefined,id);
    for(const source of ['return entity has tag actor "enemy"','return entity with tag "enemy"',
        'trigger entity event actor "flash"','trigger entities at event 2 3 "flash"'])
        assert.ok(BAStard.diagnose({handlers:{touch:source}}).length,source);
    assert.ok(BAStard.helperRegistry.descriptors.every(descriptor=>!Object.hasOwn(descriptor,"authoring")));
    assert.equal(BAStard.VERSION,35);
});

test("the authoring reference's complete script examples compile with the production grammar", () => {
    const guide = fs.readFileSync(path.join(root, "docs/BAStard-natural-syntax.md"), "utf8");
    const examples = [...guide.matchAll(/^```text\n([\s\S]*?)^```/gm)];
    assert.ok(examples.length >= 6);
    for (const [index, [, source]] of examples.entries()) {
        // A guide example can name its handler when it needs facts/helpers
        // outside a Map Entity Touch context, such as a selected party member.
        const handler = source.match(/^# Handler: (\w+)$/m)?.[1] ?? "touch";
        assert.deepEqual(BAStard.diagnose({
            sourceName: `authoring-reference:${index + 1}`,
            handlers: { [handler]: source },
        }), [], source);
        assertModern(source, `authoring-reference:${index + 1}`);
    }
});

test("all packaged Worlds compile with canonical syntax and match their editable archive sources",async()=>{
    const {world}=fixture({hearing:true});
    const archives=[...fs.readdirSync(root).filter(file=>file.endsWith(".tqworld")),
        ...["examples","worlds"].flatMap(dir=>fs.readdirSync(path.join(root,dir)).filter(file=>file.endsWith(".tqworld")).map(file=>`${dir}/${file}`))].sort();
    // The distributed source snapshot contains eleven packaged worlds; verify
    // all of them instead of requiring examples not shipped in this archive.
    assert.ok(archives.length >= 11);
    for(const file of archives){
        const opened=await Package.open(new Blob([fs.readFileSync(path.join(root,file))]));
        try{
            const canonical=sources.find(source=>source.file===file);
            for(const owner of canonical?.owners??[]){
                const actual=owner.path.reduce((value,key)=>value[key],opened.worldData);
                assert.deepEqual(actual.scripts,owner.scripts,`${file}: ${owner.path.join("/")}`);
            }
            assert.equal(world.fromData(opened.worldData),true,file);
            for(const entry of world.getScriptOwners()){
                const result=world.getScriptProgram(entry.owner);
                assert.equal(result.diagnostics.length,0,`${file}: ${entry.path}: ${JSON.stringify(result.diagnostics)}`);
                for(const source of [entry.owner.scripts?.common?.source,...Object.values(entry.owner.scripts?.events??{}).map(event=>event.source)])
                    if(typeof source==="string")assertModern(source,`${file}: ${entry.path}`);
            }
        }finally{opened.assetStore.close();}
    }
});

test("fixture-generated packages match every editable script owner, including BOOSTA and route patrol", async () => {
    const { generated } = require("../../../scripts/build/rebuildNaturalSyntaxExamples.cjs");
    const scriptOwners = (value, keys = [], result = {}) => {
        if (!value || typeof value !== "object") return result;
        if (value.scripts) result[keys.join("/")] = JSON.parse(JSON.stringify(value.scripts));
        for (const [key, child] of Object.entries(value))
            if (key !== "scripts") scriptOwners(child, [...keys, key], result);
        return result;
    };
    for (const [builder, file] of generated) {
        const source = require(path.join(root, "tests/fixtures", `${builder}.cjs`));
        const expected = await (source.createWorld ?? source)();
        const opened = await Package.open(new Blob([fs.readFileSync(path.join(root, "examples", file))]));
        try { assert.deepEqual(scriptOwners(opened.worldData), scriptOwners(expected), file); }
        finally { opened.assetStore.close(); }
    }
});

test("the development fixture compiles and keeps member-valued facts distinct from entity aliases",()=>{
    const box={},Cache=require("../../../scripts/engine/Scripting/BAStardProgramCache.js"),cache=new Cache();
    vm.runInNewContext(fs.readFileSync(path.join(root,"tests/fixtures/development-world.js"),"utf8"),box);
    const data=box.TARDQUEST_DEVELOPMENT_WORLD_FIXTURE;
    // This is a source-only fixture audit; media dimensions are verified by
    // the package/editor suites independently of language migration.
    function visit(owner,keys=[]){
        if(!owner||typeof owner!=="object")return;
        if(owner.scripts){
            const defaults=owner.definitionId?(keys.includes("party")?data.partyMemberDefinitions:data.entityDefinitions)[owner.definitionId]:null;
            const result=cache.get(owner,keys.join("/")||"world",defaults,null,keys.length?[{source:data.scripts.common.source,name:"world:functions"}]:[]);
            assert.equal(result.diagnostics.length,0,`${keys.join("/")}: ${JSON.stringify(result.diagnostics)}`);
            for(const source of [owner.scripts.common?.source,...Object.values(owner.scripts.events??{}).map(event=>event.source)])
                if(typeof source==="string")assertModern(source,keys.join("/"));
        }
        for(const [key,value]of Object.entries(owner))if(key!=="scripts"&&value&&typeof value==="object")visit(value,[...keys,key]);
    }
    visit(data);
    const equipment=data.ringDefinitions.ringOfStinky;
    assert.match(equipment.scripts.events.remove.source,/event actor has a/);
    assert.match(equipment.scripts.events.remove.source,/dynamics entity/);
    assert.match(data.itemDefinitions.cupOfLean.scripts.events.afterUse.source,/event target/);
});
