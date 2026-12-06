import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/march-energy.js',import.meta.url),'utf8');
async function run({small=2,large=3,flower=0,heart=0,mutate=true,cancel=false}={}){
    let open=true,energy=0,calls=0,selected=null,time=0;
    const rows=[{id:600001,count:small},{id:600002,count:large},{id:0,count:0},{id:700003,count:flower},{id:700004,count:heart},{id:999999,count:900}].map(r=>({
        ItemId:r.id,PropItem:{_itemCount:r.count},node:{activeInHierarchy:true},getShopItemType:()=>r.id===0?1:0}));
    const p={ItemList:rows,LabEnergy:{get string(){return energy+' / 100';}},BtnUse:{active:true},
        OnUserItemClick(id){this.CurrItemIndex=rows.findIndex(r=>r.ItemId===id);},
        UseItem(){calls++;selected=rows[this.CurrItemIndex].ItemId;if(mutate){rows[this.CurrItemIndex].PropItem._itemCount--;energy+=({600001:10,600002:50,700003:30,700004:30})[selected];}},
        OnCloseClick(){open=false;}};
    const root={get activeInHierarchy(){return open;},children:[],getComponent:t=>t==='BuyEnergyPanel'?p:null};
    const window={cc:{director:{getScene:()=>root}},TOPWAR_SURVEY_CONTROL:{cancelled:cancel}};
    const ctx=vm.createContext({window,setTimeout:fn=>{time+=100;fn();},Date:{now:()=>time}});vm.runInContext(source,ctx);
    const result=await window.TOPWAR_MARCH_ENERGY.useOne();return {result,calls,selected};
}
test('uses exactly one owned small potion, verifies count/energy and closes dialog',async()=>{const r=await run();assert.equal(r.result.ok,true);assert.equal(r.calls,1);assert.equal(r.selected,600001);assert.equal(r.result.after,10);});
test('uses large potion only when small potions are unavailable',async()=>{const r=await run({small:0});assert.equal(r.result.ok,true);assert.equal(r.selected,600002);assert.equal(r.calls,1);});
test('does not use premium purchase or unknown consumables when regular potions are absent',async()=>{const r=await run({small:0,large:0});assert.equal(r.result.ok,false);assert.equal(r.calls,0);});
test('unverified response never consumes another item',async()=>{const r=await run({mutate:false});assert.equal(r.result.ok,false);assert.equal(r.calls,1);});
test('stop request prevents consuming an item',async()=>{const r=await run({cancel:true});assert.equal(r.calls,0);assert.equal(r.result.ok,false);});

test('confirmed 30-energy flower precedes 50-energy potion',async()=>{const r=await run({small:0,flower:1});assert.equal(r.result.ok,true);assert.equal(r.selected,700003);assert.equal(r.result.after,30);assert.equal(r.result.expectedRecovery,30);});
test('confirmed heart works when small potion and flower are unavailable',async()=>{const r=await run({small:0,heart:1});assert.equal(r.result.ok,true);assert.equal(r.selected,700004);assert.equal(r.calls,1);assert.equal(r.result.after,30);});
