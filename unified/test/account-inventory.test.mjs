import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
function harness(count = 3568, realId = null) {
    const bag = {curItemID: null};
    const clicks = [];
    const panel = {getComponent: () => bag};
    const scroll = {scrollToOffset() {}, getMaxScrollOffset: () => ({y:0}), getScrollOffset: () => ({y:0})};
    const prop = {path: 'Home/BagPanel/New ScrollView/view/content/Item/PropItem',
        getComponent(type) {
            if (type === 'PropItem') return {_ItemId:1700039, _ItemType:23, _itemCount:count, _quality:5,
                ...(realId ? {clickObj:{itemData:{_itemId:realId,_amount:count}}} : {})};
            if (type === 'Button') return {clickEvents:[
                {handler:'Click_ShowDeatil', emit() {clicks.push('select');bag.curItemID=realId || 1700039;}},
                {handler:'UseItem', emit() {throw Error('Must never use items');}}
            ]};
        }};
    const context = {disposed:false, window:{cc:{Button:'Button', Toggle:'Toggle', ScrollView:'ScrollView',v2:(x,y)=>({x,y})}},
        findActiveNodeByName: () => panel,
        saleFindButtonRow: predicate => [1,2,3,4,5].map(tab=>({enabled:true,supported:true,id:tab,
            path:`Home/BagPanel/ToggleContainer/toggle${tab}`,node:{getComponent:()=>({isChecked:true})}})).find(predicate),
        pressGameButton: async id => {clicks.push(id);return {ok:true};},
        walk: (root, fn) => {fn({name:'New ScrollView',getComponent:()=>scroll});fn(prop);},
        isActive: () => true, nodePath: node => node.path || '', saleSleep:async()=>{},
        collectTextsUnderNode: () => [{path:'Home/BagPanel/bottomBg/selItemD/New Layout/name',text:'구조 편지'}],
        closeSalePanelByName:async()=>({ok:true})};
    vm.createContext(context);
    const start = source.indexOf('    async function collectAccountInventory(');
    vm.runInContext(source.slice(start, source.indexOf('    async function collectAccountTitanSweep(',start)),context);
    return {context, clicks};
}
test('inventory scans five tabs, retains exact count and deduplicates items across tabs',async()=>{
    const {context,clicks}=harness();
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,true);
    assert.equal(result.tabs.length,5);
    assert.equal(result.count,1);
    assert.equal(result.items[0].count,3568);
    assert.equal(result.items[0].name,'구조 편지');
    assert.equal(clicks.filter(value=>value==='select').length,1);
    assert.equal(result.close.ok,true);
});
test('invalid inventory counts do not produce successful collection',async()=>{
    const {context}=harness(NaN);
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,false);
    assert.match(result.errors[0].reason,/수량/);
});
test('inventory resolves a display icon ID to the actual BagItem selection ID', async()=>{
    const {context}=harness(603,60202);
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,true);
    assert.equal(result.items[0].itemId,60202);
    assert.equal(result.items[0].displayItemId,1700039);
    assert.equal(result.items[0].count,603);
    assert.equal(result.items[0].name,'구조 편지');
});
