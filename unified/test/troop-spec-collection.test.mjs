import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../../information/'+name,import.meta.url),'utf8');
const source=read('troop-spec-collection.js');
function setup({failNumber=null,preparationFailure=false}={}){
    const calls=[];
    const survey={restored:true,errors:[],presets:[
        ...[1,2,3].map(number=>({number,eligible:true,armyName:({1:'공군',2:'해군',3:'육군'})[number],reasons:[]})),
        {number:4,eligible:false,reasons:['DUPLICATE_PRESET'],duplicateOf:1},
        {number:5,eligible:false,reasons:['DUPLICATE_PRESET'],duplicateOf:2},
        {number:6,eligible:false,reasons:['UNITS_NOT_FULL']},
        {number:7,eligible:false,reasons:['HUNTING_HERO_INCLUDED']},
        {number:8,eligible:false,reasons:['COMBAT_HERO_NOT_VERIFIED']}
    ]};
    const sale={ok:true,qualityOk:true,pendingCollectors:[],profile:{summary:{ok:true}},heroes:{ok:true,detailQualityOk:true},
        inventory:{complete:true,close:{ok:true}},decorationCatalog:{complete:true,close:{ok:true}},
        beasts:{ok:true,qualityOk:true},arsenal:{ok:true,qualityOk:true},formation:{ok:true,qualityOk:true},htChips:{ok:true,qualityOk:true},account:{missingFields:[]}};
    const window={cc:{director:{getScene:()=>({activeInHierarchy:true,children:[],getComponent:()=>null})}},
        TOPWAR_CHARACTER_SALE_DATA:sale,
        TOPWAR_MARCH_LIVE_RUN:async options=>{
            if(options.prepareOnly){calls.push('prepare');return preparationFailure?{phase:'DARK_SEARCH_CELL_NOT_FOUND',reason:'no target',loadedSearchCells:[]}:{ok:true};}
            calls.push(options.number);const ok=options.number!==failNumber;
            return{number:options.number,ok,report:ok?{actualPower:100+options.number,totalTroops:431}:null,worldReturn:{ok},errors:ok?[]:['return failed']};
        },
        TOPWAR_MARCH_PRESET_SURVEY:async()=>survey,
        TOPWAR_MARCH_RETURN_TO_WORLD:async()=>({ok:true,finalState:'WORLD'})};
    vm.runInNewContext(source,{window,setTimeout,Date});
    return{window,calls,sale,collect:options=>window.TOPWAR_TROOP_SPEC_COLLECTION.collect(options)};
}
test('libraries install without any navigation selection or attack side effects',()=>{
    const window={};const ctx=vm.createContext({window});
    for(const [file,fn,opt]of [['march-live-test.js','runMarchLiveTest','TOPWAR_MARCH_LIVE_OPTIONS'],['march-preset-survey.js','surveyMarchPresets','TOPWAR_PRESET_SURVEY_OPTIONS']]){
        const text=read(file),marker=`    return ${fn}(window.${opt} || {});`;
        assert.ok(text.includes(marker));vm.runInContext(text.replace(marker,'    return undefined;'),ctx);
    }
    assert.equal(typeof window.TOPWAR_MARCH_LIVE_RUN,'function');
    assert.equal(typeof window.TOPWAR_MARCH_RETURN_TO_WORLD,'function');
    assert.equal(typeof window.TOPWAR_MARCH_PRESET_SURVEY,'function');
    assert.equal(window.TOPWAR_MARCH_LIVE_TEST,undefined);
});
test('all eligible numbers run serially and results merge into character data',async()=>{
    const m=setup();assert.deepEqual(m.calls,[]);const r=await m.collect();
    assert.deepEqual(m.calls,['prepare',1,2,3]);assert.equal(r.ok,true);assert.equal(r.complete,true);
    assert.equal(r.skipped.length,5);assert.equal(m.sale.troopSpecs,r);assert.equal(m.sale.ok,true);
    assert.equal(r.worldReturn.finalState,'WORLD');
});
test('explicit number selection runs only that eligible preset',async()=>{
    const m=setup();const r=await m.collect({numbers:[2],merge:false});
    assert.deepEqual(m.calls,['prepare',2]);assert.equal(r.items[0].number,2);assert.equal(m.sale.troopSpecs,undefined);
});
test('unverified return state stops subsequent attacks and marks result incomplete',async()=>{
    const m=setup({failNumber:2});const r=await m.collect();
    assert.deepEqual(m.calls,['prepare',1,2]);assert.equal(r.ok,false);assert.equal(r.complete,false);
    assert.equal(r.items[0].report.actualPower,101);assert.ok(m.sale.pendingCollectors.includes('troopSpecs'));
});
test('no eligible requested numbers does not claim a completed survey',async()=>{
    const m=setup();const r=await m.collect({numbers:[6,7]});
    assert.deepEqual(m.calls,['prepare']);assert.equal(r.ok,false);assert.equal(r.items.length,0);
});

test('failed entry preserves the preparation evidence and stops before survey or attack',async()=>{
 const m=setup({preparationFailure:true});const r=await m.collect();
 assert.equal(r.ok,false);assert.equal(r.preparation.phase,'DARK_SEARCH_CELL_NOT_FOUND');
 assert.match(r.errors[0].reason,/DARK_SEARCH_CELL_NOT_FOUND/);
 assert.deepEqual(m.calls,['prepare']);assert.equal(r.worldReturn.ok,true);
});
