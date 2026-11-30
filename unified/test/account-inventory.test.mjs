import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
function harness(count = 3568, realId = null, distinctPages = false) {
    let mainTab = 1, subtab = 1;
    const itemId = () => distinctPages ? mainTab * 100 + ((mainTab === 3 || mainTab === 4) ? subtab : 0) : 1700039;
    const bag = {curItemID: null};
    const clicks = [];
    const panel = {getComponent: () => bag};
    const content = {};
    const scroll = {content,scrollToOffset() {}, getMaxScrollOffset: () => ({y:0}), getScrollOffset: () => ({y:0})};
    const roots = {3:{path:'Home/BagPanel/BuildingNode'},4:{path:'Home/BagPanel/BagHeroNode'}};
    const rawRecord = () => ({_itemId:realId||itemId(),_amount:count,Type:mainTab===3?1:0,
        _data:{quality:5,level:1,group:123},
        GetName(){return this._data?.name==='set_name'?'테스트 세트':'구조 편지';}});
    roots[3].getComponent=()=>subtab===1?
        {_suitInfo:{10:[rawRecord()]},_itemList:[{id:10,name:'set_name',group_content:'123'}]}:
        {_itemList:[[rawRecord()]]};
    roots[4].getComponent=()=>({_bagList:[rawRecord()]});
    const prop = {path: 'Home/BagPanel/New ScrollView/view/content/Item/PropItem',
        getComponent(type) {
            if (type === 'PropItem') return {_ItemId:itemId(), _ItemType:23, _itemCount:count, _quality:5,
                ...(realId ? {clickObj:{itemData:{_itemId:realId,_amount:count}}} : {})};
            if (type === 'Button') return {clickEvents:[
                {handler:'Click_ShowDeatil', emit() {clicks.push('select');bag.curItemID=realId || itemId();}},
                {handler:'UseItem', emit() {throw Error('Must never use items');}}
            ]};
        }};
    const context = {disposed:false, window:{cc:{Button:'Button', Toggle:'Toggle', ScrollView:'ScrollView',v2:(x,y)=>({x,y})}},
        findActiveNodeByName: () => panel,
        saleFindButtonRow: predicate => [...[1,2,3,4,5].map(tab=>({enabled:true,supported:true,id:tab,
            path:`Home/BagPanel/ToggleContainer/toggle${tab}`,node:{getComponent:()=>({isChecked:true})}})),
            ...[3,4].flatMap(tab=>[1,2].map(sub=>({enabled:true,supported:true,id:`${tab}:${sub}`,
                path:roots[tab].path+`/ToggleContainer/toggle${sub}`,
                node:{parent:{parent:roots[tab]},getComponent:()=>({isChecked:true})}})))].find(predicate),
        pressGameButton: async id => {clicks.push(id);if(typeof id==='number')mainTab=id;else subtab=Number(id.split(':')[1]);return {ok:true};},
        walk: (root, fn) => {fn({name:'New ScrollView',getComponent:()=>scroll});fn(prop);},
        isActive: () => true, nodePath: node => node.path || '', saleSleep:async()=>{},
        withinGameRoot: (node,root) => node===prop && root===content,
        collectTextsUnderNode: () => [{path:'Home/BagPanel/bottomBg/selItemD/New Layout/name',text:'구조 편지'}],
        closeSalePanelByName:async()=>({ok:true})};
    vm.createContext(context);
    const start = source.indexOf('    function readBagSubtabData(');
    vm.runInContext(source.slice(start, source.indexOf('    async function collectAccountTitanSweep(',start)),context);
    return {context, clicks, roots};
}
test('inventory scans five tabs, retains exact count and deduplicates items across tabs',async()=>{
    const {context,clicks}=harness();
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,true);
    assert.equal(result.tabs.length,5);
    assert.equal(result.count,2);
    assert.equal(result.items[0].count,3568);
    assert.equal(result.items[0].name,'구조 편지');
    assert.equal(clicks.filter(value=>value==='select').length,1);
    assert.equal(result.close.ok,true);
});
test('inventory covers all seven pages including decoration and hero subtabs',async()=>{
    const {context,clicks}=harness(10,null,true);
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,true);
    assert.equal(result.count,7);
    assert.equal(result.tabs[2].subtabs.length,2);
    assert.equal(result.tabs[3].subtabs.length,2);
    assert.deepEqual(clicks.filter(value=>typeof value==='string'&&value.includes(':')),['3:1','3:2','4:1','4:2']);
    assert.ok(result.items.some(item=>item.itemId===301));
    assert.ok(result.items.some(item=>item.itemId===402));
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
test('a raw subtab item with an unreadable name cannot be reported complete',async()=>{
    const {context,roots}=harness();
    roots[4].getComponent=()=>({_bagList:[{_itemId:99999,_amount:1}]});
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,false);
    assert.match(result.errors[0].reason,/99999/);
    assert.equal(result.tabs[3].subtabs[0].complete,false);
});
test('decoration set output preserves set membership and reads records without selecting them',async()=>{
    const {context,clicks}=harness(5,null,true);
    const result=await context.collectAccountInventory();
    assert.equal(result.ok,true);
    assert.equal(result.decorationSets.length,1);
    assert.equal(result.decorationSets[0].setId,'10');
    assert.equal(result.decorationSets[0].name,'테스트 세트');
    assert.equal(result.decorationSets[0].items[0].itemId,301);
    assert.equal(result.decorationSets[0].items[0].count,5);
    assert.equal(clicks.filter(value=>value==='select').length,3);
});
