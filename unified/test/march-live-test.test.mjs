import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/march-live-test.js',import.meta.url),'utf8');
async function run({full=false,wrongReport=false,notFull=false,closeFails=false,extraTroops=0,clonedComparison=false,missingPlayerMarch=false,badComparisonMarch=false,missingArmor=false,rawArmor=false,missingEffects=false}={}) {
    let attacks=0,recalls=0,now=0,comparisonOpen=false;
    const navigation=[];
    const params={heroList:[332,338,334],formationV2:1002,armyListNew:[{pos:1,armyId:905103,armyNum:48}]};
    function node(type,component) {const n={name:type,activeInHierarchy:true,children:[],getComponent:t=>t===type?component:null};if(component)component.node=n;return n;}
    const ui={myMarchLabel:{string:full?'7/7':'6/7'},cells:[]};
    function cell(id) {return {_marchId:id,node:{activeInHierarchy:true,getSiblingIndex:()=>0},LastMarchItem:true,
        getMarchInfo:()=>({marchId:id}),sendRecallMarchToServer(){recalls++;ui.cells=[];ui.myMarchLabel.string='6/7';}};}
    ui.cells=[cell('old')];
    const reportStr={battle:{fightType:4,fightMarches:[{attMarchId:'new'}]}};
    const detail={reportStr};
    const mail={mailData:{reportId:'report',mailId:'mail',mailType:11,toUser:'self',sendTime:1},mailDetailData:detail};
    const list={m_marchData:{attMarchId:wrongReport?'other':'new',attBattlePowerVal:235595523,attArmyNum:48,attExtraArmyNum:extraTroops},m_detailData:detail,
        onDetailButtonClick(){comparisonOpen=true;}};
    const comparison={_MailData:clonedComparison?JSON.parse(JSON.stringify(detail)):detail,_fightType:4,_fightIndex:0,_Attacker:true,_LeftPlayer:{marchId:missingPlayerMarch?undefined:badComparisonMarch?'other':'new',uid:'self'},
        BuffContent:{children:[980103,980203,930103,930003,990205,990202].filter(id=>!missingArmor||id!==990205).map(id=>({name:String(id),getChildByName:name=>({getComponent:()=>({string:name==='name'?'test':'10%'})})}))}};
    if(missingArmor){
        if(!missingEffects)comparison._LeftPlayer.effectBuffs=rawArmor?[{id:990205,val:100}]:[];
        comparison.checkBuffSkip=()=>false;
        comparison.AddOneBuffToBuffPool=(id,value,pool)=>({...pool,[id]:{left:value}});
    }
    const panel={_PresetMarchNum:0,fightNode:{activeInHierarchy:true},heroArmyNum:{string:notFull?'48/50':'48/48'},getBattleParams:()=>params,
        StartFight(){attacks++;ui.cells.push(cell('new'));}};
    const panelNode=node('BattleEmPanel',panel), uiNode=node('NWorldMapUIMyMarchComponent',ui),mailNode=node('NMailBattlePanel',mail),listNode=node('NBPWidgetArmyListNew',list),comparisonNode=node('BattleReportComparisonPanel',comparison);
    const root={activeInHierarchy:true,children:[panelNode,uiNode],getComponent:()=>null};
    const group={btn_itemPress(){navigation.push('dark-group');root.children.push(inboxNode);}};
    const groupNode=node('NMailGroupPanel',group),darkNode=node('NMailGroupItem',{itemData:{showType:6}});
    groupNode.children.push(darkNode);
    const inbox={_mailGroupData:{showType:6},loadMails(){}};
    const inboxNode=node('NMailListPanel',inbox);
    const item=node('NMailItem',{mailData:mail.mailData,ClickItem(){navigation.push('open-report');root.children.push(mailNode,listNode);}});
    inboxNode.children.push(item);
    mail.close=()=>{navigation.push('close-report');root.children=root.children.filter(n=>n!==mailNode&&n!==listNode);};
    comparison.close=()=>{navigation.push('close-stats');if(!closeFails)root.children=root.children.filter(n=>n!==comparisonNode);};
    inbox.close=()=>{navigation.push('close-inbox');root.children=root.children.filter(n=>n!==inboxNode);};
    group.close=()=>{navigation.push('close-mail');root.children=root.children.filter(n=>n!==groupNode);};
    panel.StartFight=()=>{attacks++;ui.cells.push(cell('new'));root.children=root.children.filter(n=>n!==panelNode);};
    list.onDetailButtonClick=()=>{navigation.push('stats');comparisonOpen=true;root.children.push(comparisonNode);};
    const button={interactable:true,clickEvents:[{handler:'onClick'}]};
    const mailButton=node('Button',button);mailButton.name='btnMail';
    mailButton.parent={name:'btnMail',parent:{name:'RightBottom',parent:{name:'NMainUIVB',parent:{name:'MainUIWrapper'}}}};
    root.children.push(mailButton);
    const window={cc:{director:{getScene:()=>root},Label:'Label',Button:'Button',Component:{EventHandler:{emitEvents(){navigation.push('mail-button');root.children.push(groupNode);}}}},
        TOPWAR_NAV:{STATE:{WORLD:'WORLD'},goto:async()=>{navigation.push('world');return {ok:true};},detect:()=>({state:'WORLD'})},
        TOPWAR_PRESET_SURVEY_RESULT:{presets:[{number:1,eligible:true,params,armyTypes:[301],armyName:'공군'}]}};
    const context=vm.createContext({window,console:{log(){}},setTimeout:fn=>{fn();},Date:{now:()=>now+=1000},copy(){}});
    let thrown=null;try {await vm.runInContext(source,context);}catch(e){thrown=e;}
    return {result:window.TOPWAR_MARCH_LIVE_RESULT,attacks,recalls,comparisonOpen,thrown,navigation};
}
test('one real dispatch accepts only matching report and reads actual report power',async()=>{
    const r=await run();assert.equal(r.attacks,1);assert.equal(r.recalls,0);assert.equal(r.result.ok,true);
    assert.equal(r.result.report.actualPower,235595523);assert.equal(r.result.report.totalTroops,48);assert.equal(r.result.report.stats.length,6);
    assert.deepEqual(r.navigation,['mail-button','dark-group','open-report','stats','close-stats','close-report','close-inbox','close-mail','world']);
    assert.equal(r.result.worldReturn.ok,true);
    assert.equal(r.result.worldReturn.finalState,'WORLD');
});
test('full queue recalls exactly one bottom march and verifies return before dispatch',async()=>{
    const r=await run({full:true});assert.equal(r.recalls,1);assert.equal(r.attacks,1);assert.equal(r.result.recall.returned,true);assert.equal(r.result.ok,true);
});
test('total report troops includes separately reported formation reinforcement',async()=>{
    const r=await run({extraTroops:40});
    assert.equal(r.result.ok,true);assert.equal(r.result.report.primaryTroops,48);
    assert.equal(r.result.report.reinforcementTroops,40);assert.equal(r.result.report.totalTroops,88);
});
test('cloned report objects are matched by stable IDs rather than JavaScript object identity',async()=>{
    const r=await run({clonedComparison:true});assert.equal(r.result.ok,true);
    assert.equal(r.result.report.comparisonBinding,'LEFT_PLAYER_MARCH_ID');
});
test('report fight index proves the march when legacy player record has no march ID',async()=>{
    const r=await run({clonedComparison:true,missingPlayerMarch:true});assert.equal(r.result.ok,true);
    assert.equal(r.result.report.comparisonBinding,'REPORT_FIGHT_MARCH_INDEX');
});
test('different player march is rejected even if the report index contains the expected march',async()=>{
    const r=await run({badComparisonMarch:true});assert.equal(r.result.ok,false);
    assert.equal(r.result.comparisonDiagnostics.reason,'왼쪽 플레이어 출정 ID 불일치');
    assert.equal(r.result.worldReturn.ok,true);
});
test('another march report is never accepted and does not trigger another attack',async()=>{
    const r=await run({wrongReport:true});assert.equal(r.attacks,1);assert.equal(r.result.ok,false);assert.equal(r.result.report,null);
});
test('partly filled units cause no attack and no recall',async()=>{
    const r=await run({notFull:true});assert.equal(r.attacks,0);assert.equal(r.recalls,0);assert.match(String(r.thrown),/정원을 채우지/);
});
test('failed report window closure retains collected data but does not claim successful world return',async()=>{
    const r=await run({closeFails:true});
    assert.equal(r.result.report.actualPower,235595523);
    assert.equal(r.result.ok,false);
    assert.equal(r.result.worldReturn.ok,false);
    assert.equal(r.navigation.includes('world'),false);
});
test('starting outside deployment moves to world and opens search without guessing an attack target',async()=>{
    const calls=[];
    class Node {
        constructor(name,components={}){this.name=name;this.components=components;this._components=Object.values(components);this.children=[];this.activeInHierarchy=true;}
        getComponent(type){return this.components[type]||null;}
    }
    class Component {}
    class SearchPanel extends Component {constructor(){super();this.selectedType=2;} onSearch(){throw Error('Unverified search must not execute');}}
    const root=new Node('Home');
    const ui={onBtnClickMonsterSearch(){calls.push('open-search');root.children.push(new Node('WorldUIMonsterSearchNew',{SearchPanel:new SearchPanel()}));}};
    root.children.push(new Node('UI',{NWorldMapUIComponent:ui}));
    const window={cc:{director:{getScene:()=>root},Node,Component,Asset:class {},Label:'Label',RichText:'RichText',js:{getClassName:c=>c.constructor.name}},
        TOPWAR_NAV:{STATE:{WORLD:'WORLD'},goto:async target=>{calls.push(target);return {ok:true};}}};
    await vm.runInNewContext(source,{window,setTimeout:fn=>fn(),console:{log(){}},copy(){}});
    assert.deepEqual(calls,['WORLD','open-search']);
    assert.equal(window.TOPWAR_MARCH_ENTRY_SCHEMA.phase,'SEARCH_NOT_READY');
    assert.equal(window.TOPWAR_MARCH_ENTRY_SCHEMA.dispatched,false);
});
test('four dark categories resolve to verified Odin group 61; unknown attack control is only inspected',async()=>{
    const calls=[];let now=0;
    class Component {}
    class Node {
        constructor(name,components={}){this.name=name;this.components=components;this._components=Object.values(components);this.children=[];this.activeInHierarchy=true;for(const c of this._components)c.node=this;}
        getComponent(type){return this.components[type]||null;}
        add(child){child.parent=this;this.children.push(child);return child;}
    }
    const root=new Node('NWorldMap'),pop=root.add(new Node('PopLayer'));
    class SearchCell extends Component {
        constructor(id,name){super();this._data={id,type:1};this.namelabel={string:name};}
        getId(){return this._data.id;}getType(){return this._data.type;}
    }
    class Target extends Component {onAttack(){throw Error('Unknown attack action must not execute');}}
    class Search extends Component {
        constructor(){super();this._showIndex=-1;this._minLevel=1;this._maxLevel=102;this.levelLabel={string:'레벨:3'};}
        onMonsterTabClick(){calls.push('enemy-tab');this._showIndex=0;for(const[id,name]of [[43,'암흑 육군'],[42,'암흑 해군'],[41,'암흑 공군'],[61,'암흑 오딘 육군']])this.node.add(new Node('enemy',{WorldMapMonsterSearchCellComponent:new SearchCell(id,name)}));}
        typeToggleContainerEvent(node){calls.push('select-dark:'+node.getComponent('WorldMapMonsterSearchCellComponent').getId());}
        onBtnClickMonsterSearch(){calls.push('search-request');this.node.activeInHierarchy=false;pop.add(new Node('Target',{WorldMonsterDetail:new Target()}));}
    }
    const ui={onBtnClickMonsterSearch(){calls.push('open-search');pop.add(new Node('prefabMonsterSearchNew',{WorldMapMonsterSearchComponentNew:new Search()}));}};
    root.add(new Node('UI',{NWorldMapUIComponent:ui}));
    const window={cc:{director:{getScene:()=>root},Node,Component,Asset:class {},Label:'Label',RichText:'RichText',js:{getClassName:c=>c.constructor.name}},
        TOPWAR_NAV:{STATE:{WORLD:'WORLD'},goto:async target=>{calls.push(target);return {ok:true};}}};
    await vm.runInNewContext(source,{window,setTimeout:fn=>fn(),Date:{now:()=>now+=1000},console:{log(){}},copy(){}});
    assert.deepEqual(calls,['WORLD','open-search','enemy-tab','select-dark:61','search-request']);
    assert.equal(window.TOPWAR_MARCH_ENTRY_SCHEMA.searchSelection.id,61);
    assert.equal(window.TOPWAR_MARCH_ENTRY_SCHEMA.phase,'DARK_SEARCH_SENT');
    assert.equal(window.TOPWAR_MARCH_ENTRY_SCHEMA.dispatched,false);
    assert.ok(window.TOPWAR_MARCH_ENTRY_SCHEMA.components.some(c=>c.type==='Target'));
});
for(const resetAfterEnergy of [false,true])test(resetAfterEnergy?'energy dialog target reset re-searches once and preserves potion/recall history':'verified target uses single attack entry and recalls bottom queue before opening deployment',async()=>{
    let now=0,entryCount=0;const calls=[];
    class Component {}
    class Node {
        constructor(name,components={}){this.name=name;this.components=components;this._components=Object.values(components);this.children=[];this.activeInHierarchy=true;for(const c of this._components)c.node=this;}
        getComponent(t){return this.components[t]||null;} getChildByName(name){return this.children.find(n=>n.name===name);}
        add(n){n.parent=this;this.children.push(n);return n;} getSiblingIndex(){return 0;}
    }
    const root=new Node('NWorldMap'),pop=root.add(new Node('PopLayer'));
    const params={heroList:[332,338,334],formationV2:1002,armyListNew:[{pos:1,armyId:905103,armyNum:48}]};
    const march={myMarchLabel:{string:'1/1'},cells:[]};
    const bottom={_marchId:'old',node:new Node('cell'),LastMarchItem:true,getMarchInfo:()=>({}),sendRecallMarchToServer(){calls.push('recall');march.cells=[];march.myMarchLabel.string='0/1';}};
    march.cells.push(bottom);root.add(new Node('March',{NWorldMapUIMyMarchComponent:march}));
    const preset=new Node('0');preset.add(new Node('normal'));
    class Panel extends Component {
        constructor(){super();this._PresetMarchNum=-1;this.fightNode={activeInHierarchy:true};this.heroArmyNum={string:'48/48'};this.presetMarchBtnList=[preset];}
        getBattleParams(){return params;}onPresetMarchBtnClick(){this._PresetMarchNum=0;}
        StartFight(){calls.push('dispatch');this.node.activeInHierarchy=false;march.cells.push({_marchId:'new',node:new Node('cell')});}
    }
    class Enemy extends Component {
        constructor(){super();this.nameLabel={string:'암흑 오딘 육군'};}
        onBtnClickAtack(_e,mode){calls.push('attack-entry:'+mode);this.node.activeInHierarchy=false;if(resetAfterEnergy&&entryCount++===0){pop.add(new Node('Energy',{BuyEnergyPanel:{}}));return;}pop.add(new Node('BattlePanel',{BattleEmPanel:new Panel()}));}
    }
    class Cell extends Component {constructor(){super();this._data={id:61,type:1};this.namelabel={string:'암흑 오딘 육군'};}getId(){return 61;}getType(){return 1;}}
    class Search extends Component {
        constructor(){super();this._showIndex=0;this._minLevel=96;this._maxLevel=106;this.levelLabel={string:'96'};}
        onMonsterTabClick(){this.node.add(new Node('enemy',{WorldMapMonsterSearchCellComponent:new Cell()}));}
        typeToggleContainerEvent(){}
        onBtnClickMonsterSearch(){this.node.activeInHierarchy=false;const n=pop.add(new Node('Enemy',{NWorldMapNEnemy:new Enemy()}));n.add(new Node('Btn',{Button:{interactable:true,clickEvents:[{handler:'onBtnClickAtack',customEventData:'0'}]}}));}
    }
    root.add(new Node('UI',{NWorldMapUIComponent:{onBtnClickMonsterSearch(){pop.add(new Node('prefabMonsterSearchNew',{WorldMapMonsterSearchComponentNew:new Search()}));}}}));
    const window={cc:{director:{getScene:()=>root},Node,Component,Asset:class {},Label:'Label',RichText:'RichText',Button:'Button',js:{getClassName:c=>c.constructor.name}},
        TOPWAR_MARCH_ENERGY:{useOne:async()=>{calls.push('energy');for(const n of pop.children)if(n.name==='Energy')n.activeInHierarchy=false;return {ok:true,used:true,amount:1,itemId:600001};}},
        TOPWAR_NAV:{STATE:{WORLD:'WORLD'},goto:async()=>({ok:true})},
        TOPWAR_PRESET_SURVEY_RESULT:{candidateNumbers:[1],presets:[{number:1,eligible:true,params,armyTypes:[301],armyName:'공군'}]}};
    await vm.runInNewContext(source,{window,setTimeout:fn=>fn(),Date:{now:()=>now+=1000},console:{log(){}},copy(){}});
    assert.deepEqual(calls,resetAfterEnergy?['recall','attack-entry:0','energy','attack-entry:0','dispatch']:['recall','attack-entry:0','dispatch']);
    assert.equal(window.TOPWAR_MARCH_LIVE_RESULT.energyUses.length,resetAfterEnergy?1:0);
    assert.equal(window.TOPWAR_MARCH_LIVE_RESULT.recall.returned,true);
    assert.equal(window.TOPWAR_MARCH_LIVE_RESULT.dispatchCalls,1);
    assert.equal(window.TOPWAR_MARCH_ENTRY_RUNNING,false);
});

test('omitted armor is zero only when a complete native report pool confirms absence',async()=>{
 const zero=await run({missingArmor:true});assert.equal(zero.result.ok,true);
 const stat=zero.result.report.stats.find(s=>s.id===990205);
 assert.equal(stat.value,'0%');assert.equal(stat.source,'REPORT_EFFECT_POOL_ZERO');
 const unknown=await run({missingArmor:true,missingEffects:true});assert.equal(unknown.result.ok,false);
 const nonzero=await run({missingArmor:true,rawArmor:true});assert.equal(nonzero.result.ok,false);
});
