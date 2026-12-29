import test from 'node:test';
import assert from 'node:assert/strict';
import {createMonitor} from '../src/features/auto-service/monitor.js';
import {shop,mothership,gathering} from '../src/features/auto-service/checks.js';

const signal=new AbortController().signal;
const node=(name,children=[],props={})=>({name,children,activeInHierarchy:true,getComponent:k=>props[k]});
function fixture(){
  const scene=node('scene');
  const env={cc:{director:{getScene:()=>scene},Button:'button',Toggle:'toggle',Component:{EventHandler:{emitEvents:events=>events[0]()}}},
    TOPWAR_NAV:{detect:()=>({state:'BASE'}),closeSalePanelByName:name=>{scene.children=scene.children.filter(n=>n.name!==name)}}};
  return {env,scene};
}
test('startup goes only to world, without events or profile',async()=>{
  const {env}=fixture(),calls=[];
  env.TOPWAR_NAV.goto=state=>{calls.push(state);return {ok:true}};
  await createMonitor(env,[]).survey(signal,()=>{},true);
  assert.deepEqual(calls,['WORLD']);
});
test('shop checks both tabs and never clicks claim',async()=>{
  const {env,scene}=fixture();
  const claim=node('claim',[],{button:{clickEvents:[()=>assert.fail()]}});
  claim._components=[{string:'받기'}];
  const group=node('tabs'),visits=[];
  const tabs=[0,1].map(i=>({isChecked:i===0,check(){visits.push(i);tabs[0].isChecked=false;this.isChecked=true;claim.activeInHierarchy=false;}}));
  group.children=tabs.map(t=>{t.node=node('tab',[],{toggle:t});t.node.parent=group;return t.node});
  scene.children=[node('btnShop',[],{button:{clickEvents:[()=>scene.children.push(node('ShopPanel',[claim,group]))]}})];
  scene.children.push(node('other',[],{_components:[{string:'상점'}],button:{clickEvents:[()=>assert.fail()]}}));
  const result=await shop(env,signal,()=>{},async()=>{});
  assert.match(result,/1건/);assert.match(result,/수령 버튼 없음/);
  assert.deepEqual(visits,[1]);assert.deepEqual(scene.children.map(n=>n.name),['btnShop','other']);
});
test('mothership restores original selection and closes panel',async()=>{
  const {env,scene}=fixture();
  const m={_curSelectMecha:4,cellSelectCall(id){this._curSelectMecha=id}};
  env.TOPWAR_NAV.inspectBuildingFeature=()=>scene.children.push(node('MechaMainPanel',[],{MechaMainPanel:m}));
  env.TOPWAR_HT_CHIP_COLLECTION={readMothership:main=>{assert.equal(main._curSelectMecha,1008);return {ok:true,currentParts:6,totalParts:9,unlockedStage:4,totalStages:6}}};
  assert.match(await mothership(env,signal,async()=>{}),/4\/6/);
  assert.equal(m._curSelectMecha,4);assert.equal(scene.children.length,0);
});
test('gathering ignores stale marches',async()=>{
  const {env}=fixture();env.TOPWAR_NAV.detect=()=>({state:'WORLD'});
  let calls=0;
  const monitor={read:()=>({rows:new Map([['부대 현황',++calls===1?'출정 2\n마지막 확인':'출정 2\n채집 중\n사냥']])})};
  assert.match(await gathering(env,monitor,signal,async()=>{}),/채집 1개/);
});
