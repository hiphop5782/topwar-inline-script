import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/ht-chip-collection.js',import.meta.url),'utf8');
const metadata=JSON.parse(fs.readFileSync(new URL('../../information/ht-chip-option-map.json',import.meta.url),'utf8'));
test('HT button uses its own character API after unified UI restores navigation API',()=>{
    const ui=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
    const handler=ui.slice(ui.indexOf("const htChipButton ="),ui.indexOf('const troopSpecButton ='));
    assert.ok(handler.includes('await api.collectHTChips('));
    assert.ok(!handler.includes('window.TOPWAR_NAV.collectHTChips'));
});
async function run({total=7,unknown=false,closeOk=true,cancelAfter=null}={}) {
    const chips=Array.from({length:7},(_,position)=>({id:'900719925474099'+position,chipId:100+position,level:25,
        mechaId:position===0?1007:0,cfg:{position,chip_type:2,color:5,set_id:1},
        getChipBuff:()=>[{buffId:unknown?'unknown':'932001',num:5500}],getRanBuff:()=>[]}));
    const panel={_selectBagTab:3,_curScreenChipSchemesIndex:0,_mechaDataId:1007,chipCountLabel:{string:total+'/3000'},
        _bagChip:[chips[3]],_mechaChipMap:new Map([[0,chips[0]]]),
        setBagTab(tab){this._selectBagTab=tab;this._bagChip=[chips[tab]];if(tab===cancelAfter)window.TOPWAR_SURVEY_CONTROL={cancelled:true};}};
    const root={activeInHierarchy:true,children:[],getComponent:t=>t==='MechaChipPanel'?panel:null};
    const window={cc:{director:{getScene:()=>root}},TOPWAR_HT_CHIP_METADATA:metadata};
    const ctx=vm.createContext({window,console:{log(){}},setTimeout:fn=>fn(),navigator:{clipboard:{writeText:async()=>{}}}});
    vm.runInContext(source.replace('  return collect(window.TOPWAR_HT_CHIP_OPTIONS||{});','  return window.TOPWAR_HT_CHIP_COLLECTION;'),ctx);
    assert.equal(window.TOPWAR_HT_CHIP_DATA,undefined);
    const result=await window.TOPWAR_HT_CHIP_COLLECTION.collect({silentCopy:true,close:async()=>({ok:closeOk})});
    assert.equal(panel._selectBagTab,3);return result;
}
test('seven slot sweep deduplicates equipped chip, maps options and restores original tab',async()=>{
    const r=await run();assert.equal(r.ok,true);assert.equal(r.qualityOk,true);assert.equal(r.count,7);
    assert.equal(r.equippedCount,1);assert.equal(r.items[0].baseOptions[0].value,55);
    assert.equal(typeof r.items[0].id,'string');assert.equal(r.tabs.length,7);
});
test('inventory count mismatch cannot succeed',async()=>{const r=await run({total:8});assert.equal(r.ok,false);assert.equal(r.complete,false);});
test('unknown option preserves raw value and fails quality',async()=>{const r=await run({unknown:true});assert.equal(r.ok,true);assert.equal(r.qualityOk,false);assert.deepEqual([...r.unknownOptionIds],['unknown']);});
test('cleanup failure cannot succeed',async()=>{const r=await run({closeOk:false});assert.equal(r.ok,false);assert.equal(r.qualityOk,false);});
test('stop preserves partial chip results, restores tab and performs cleanup',async()=>{
    const r=await run({cancelAfter:1});assert.equal(r.cancelled,true);assert.equal(r.ok,false);
    assert.equal(r.count,2);assert.equal(r.tabs.length,2);assert.equal(r.restored,true);assert.equal(r.cleanup.ok,true);
});
test('mothership reports four of six unlock stages for six repaired parts, not seven skills as seven stages',()=>{
    const window={};vm.runInNewContext(source.replace('  return collect(window.TOPWAR_HT_CHIP_OPTIONS||{});','  return window.TOPWAR_HT_CHIP_COLLECTION;'),{window});
    const cfg={position:'1|2|3|4|5|6|7|8|9',bonus_need_count:'1|2|4|6|7|9',bonus_effect:'107007,107001|107002|107003|107004|107005|107006'};
    const ids=['107007','107001','107002','107003','107004','107005','107006'],counts=[1,1,2,4,6,7,9];
    const main={_curSelectMecha:1008,_mechaList:[{mechaId:1008,mechaCfg:cfg,mechaServerData:{level:101}}],
        _skillState:ids.map((id,i)=>({mechaSkillId:id,belongMechaId:1008,curFixCount:6,needFixCount:counts[i],isOpen:counts[i]<=6}))};
    const r=window.TOPWAR_HT_CHIP_COLLECTION.readMothership(main);
    assert.equal(r.ok,true);assert.equal(r.unlockedStage,4);assert.equal(r.totalStages,6);assert.equal(r.currentParts,6);
    assert.equal(r.stages[4].unlocked,false);assert.equal(r.stages[5].unlocked,false);
    main._skillState[0].isOpen=false;assert.equal(window.TOPWAR_HT_CHIP_COLLECTION.readMothership(main).ok,false);
    main._curSelectMecha=1007;assert.equal(window.TOPWAR_HT_CHIP_COLLECTION.readMothership(main).ok,false);
});
