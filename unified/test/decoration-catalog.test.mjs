import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
const start=source.indexOf('    function classifyDecorationEffect(');
const context=vm.createContext({});
vm.runInContext(source.slice(start,source.indexOf('    async function collectDecorationCatalog(',start)),context);
const data=count=>({_id:47372,GroupId:5398,Level:2,MaxLevel:15,Name:'building_name_47371',
    _Open:false,_quality:5,_star:4,get HasNum(){return count;}});
test('decoration catalog reads live owned counts rather than a stale Open flag',()=>{
    const result=context.readCatalogDecoration(data(2),()=>'황금 용');
    assert.equal(result.owned,true);
    assert.equal(result.ownedCountAtLevel,2);
    assert.equal(result.currentLevel,2);
});
test('unowned decoration display levels do not become owned current levels',()=>{
    const result=context.readCatalogDecoration(data(0),()=>'황금 용');
    assert.equal(result.owned,false);
    assert.equal(result.currentLevel,null);
    assert.equal(result.displayLevel,2);
});
test('untranslated decoration names remain a collection failure',()=>{
    assert.throws(()=>context.readCatalogDecoration(data(1),key=>key),/번역/);
});
test('decoration effects retain original values and support multiple option groups',()=>{
    const record={...data(1),Buffs:[{id:123,str:'effect_name',num:150,valuetype:10000,numStr:'1.5%'}]};
    const item=context.readCatalogDecoration(record,key=>key==='effect_name'?'출정 육군 데미지 증가':'장식');
    assert.equal(item.effects[0].value,150);
    assert.equal(item.effects[0].displayValue,'1.5%');
    assert.equal(item.effects[0].translated,true);
    const groups=context.groupDecorationEffects([item],[{items:[item]}]);
    assert.ok(groups.some(group=>group.key==='march'));
    assert.ok(groups.some(group=>group.key==='damageIncrease'));
    assert.ok(groups.some(group=>group.key==='land'));
    for(const group of groups) assert.equal(group.items.length,1);
});
test('armor does not imply a defensive formation condition',()=>{
    const tags=context.classifyDecorationEffect('육군 방어도 증가');
    assert.ok(tags.some(tag=>tag.key==='armor'));
    assert.equal(tags.some(tag=>tag.key==='defense'),false);
    assert.ok(context.classifyDecorationEffect('기지 방어 시 데미지 감면').some(tag=>tag.key==='damageReduction'));
});
