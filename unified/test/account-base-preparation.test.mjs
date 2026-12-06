import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
function setup(initial, names=[], closeFails=false){
    let state=initial;
    const panels=names.map(name=>({name,path:'Home/UICanvas/PopLayer/Frame/CONTENT/'+name}));
    const moves=[],closed=[];
    const close=async name=>{closed.push(name);if(closeFails)return {ok:false};panels.splice(panels.findIndex(node=>node.name===name),1);return {ok:true};};
    const context={window:{TOPWAR_STARTUP_POPUPS:{close:async()=>({ok:true,closed:[]})}},STATE:{BASE:'BASE'},detect:()=>({state}),scene:()=>({}),walk:(root,fn)=>panels.forEach(fn),
        isActive:()=>true,nodePath:node=>node.path,
        closeSalePanelByName:close,closeOwnProfile:()=>close('UserInfoMainPanel'),
        goto:async target=>{moves.push(target);state=target;return {ok:true};},
        saleWaitForNode:async()=>({path:'Home/Canvas/HomeMap/BuildingNode'})};
    vm.createContext(context);
    const start=source.indexOf('    async function prepareAccountBase(');
    vm.runInContext(source.slice(start,source.indexOf('    function classifyDecorationEffect(',start)),context);
    return {context,moves,closed};
}
for(const state of ['BASE','WORLD','WORLD_MINIMAP','WORLD_MAP'])test(`account collection prepares a verified base from ${state}`,async()=>{
    const {context,moves}=setup(state);
    const result=await context.prepareAccountBase();
    assert.equal(result.ok,true);
    assert.deepEqual(moves,['BASE']);
});
test('account preparation closes known child panels before moving',async()=>{
    const {context,closed}=setup('WORLD',['HeroEquipDetailPop','HeroEquipWearPanel','HeroDetailPopup2024']);
    assert.equal((await context.prepareAccountBase()).ok,true);
    assert.deepEqual(closed,['HeroEquipDetailPop','HeroEquipWearPanel','HeroDetailPopup2024']);
});
test('failed close stops movement and prevents opening the next collector',async()=>{
    const {context,moves}=setup('WORLD',['BagPanel'],true);
    assert.equal((await context.prepareAccountBase()).ok,false);
    assert.equal(moves.length,0);
});
test('new collection child windows close before their parent and base navigation',async()=>{
    const {context,closed}=setup('BASE',['ArmyMasteryPropertyPanel','ArmyMasteryPanel','ArmyEquipAndScienceMainPanel',
        'FightFormationAdvTalentInfoPop','FightFormationAdvTalentPanel','NFightFormationAdvMain']);
    assert.equal((await context.prepareAccountBase()).ok,true);
    assert.deepEqual(closed,['ArmyMasteryPropertyPanel','ArmyMasteryPanel','ArmyEquipAndScienceMainPanel',
        'FightFormationAdvTalentInfoPop','FightFormationAdvTalentPanel','NFightFormationAdvMain']);
});
test('unrecognized open windows remain a reported blocker',async()=>{
    const {context}=setup('BASE',['UnknownPanel']);
    const result=await context.prepareAccountBase();
    assert.equal(result.ok,false);
    assert.match(result.reason,/UnknownPanel/);
});
test('weapon material child panel closes before arsenal parent',async()=>{
    const {context,closed}=setup('BASE',['ArmyEquipAndScienceMainPanel','ArmyEquipNewMaterialPanel']);
    assert.equal((await context.prepareAccountBase()).ok,true);
    assert.deepEqual(closed,['ArmyEquipNewMaterialPanel','ArmyEquipAndScienceMainPanel']);
});
test('recurring event reminder is dismissed before collection starts',async()=>{
    const {context,closed}=setup('BASE',['ActivityFunctionRemindPop']);
    assert.equal((await context.prepareAccountBase()).ok,true);
    assert.deepEqual(closed,['ActivityFunctionRemindPop']);
});
test('building entry retries once only after a verified reward interruption is dismissed',async()=>{
    let entries=0;
    const ctx=vm.createContext({prepareAccountBase:async()=>({ok:true}),
        inspectBuildingFeature:async()=>({ok:++entries===2,reason:'reward interrupted'}),
        window:{TOPWAR_STARTUP_POPUPS:{close:async()=>({ok:true,closed:[{panel:'rewardOutPanel'}]})}}});
    const start=source.indexOf('    async function openAccountBuildingFeature(');
    vm.runInContext(source.slice(start,source.indexOf('    async function collectAccountBeasts(',start)),ctx);
    await ctx.openAccountBuildingFeature('arsenal');assert.equal(entries,2);
    entries=0;ctx.window.TOPWAR_STARTUP_POPUPS.close=async()=>({ok:true,closed:[]});
    await assert.rejects(ctx.openAccountBuildingFeature('arsenal'),/reward interrupted/);assert.equal(entries,1);
});
test('old command center left by a prior version is closed before the next collector',async()=>{
    const {context,closed,moves}=setup('BASE',['HeadquartersPanelOld']);
    assert.equal((await context.prepareAccountBase()).ok,true);
    assert.deepEqual(closed,['HeadquartersPanelOld']);
    assert.deepEqual(moves,['BASE']);
});
