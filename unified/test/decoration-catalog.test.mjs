import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
const start=source.indexOf('    function readCatalogDecoration(');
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
