import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectEvents,readClaims} from '../src/features/auto-service/events.js';

function node(name,...children){
  const n={name,children,activeInHierarchy:true,_components:[],getComponent(){return this.button}};
  for(const child of children) child.parent=n;
  return n;
}
function label(string){const n=node('label');n._components.push({string});return n}
function fixture(){
  const actions=[];
  const claim=node('claim',label('수령'));
  claim.button={clickEvents:[()=>actions.push('claimed')]};
  const item=node('gift');
  item._components.push({_itemData:{name:'강화석',count:3}});
  const row=node('row',claim,item);
  const a=node('tab',label('첫 이벤트'));
  const b=node('tab',label('두번째 이벤트'),node('redPoint'));
  const root=node('activity',a,b,row);
  const panel={node:root,_curShowActivityId:1,close(){actions.push('close');root.activeInHierarchy=false},
    _toggleHandlerByActivityId:{1:{toggleComponent:{node:a}},2:{toggleComponent:{node:b,check(){
      actions.push('tab');panel._curShowActivityId=2;row.activeInHierarchy=false;
    }}}}};
  root._components.push(panel);
  root.activeInHierarchy=false;
  const icon=node('IconActivityRegular');
  icon.button={clickEvents:[()=>{actions.push('open');root.activeInHierarchy=true}]};
  const scene=node('scene',root,icon);
  const env={cc:{Button:{},director:{getScene:()=>scene},js:{getClassName:c=>c===panel?'ActivityComponent':''},
    Component:{EventHandler:{emitEvents:events=>events.forEach(f=>f())}}}};
  return {env,actions,root,claim,row};
}
test('event survey distinguishes a red dot from claimable items without claiming',async()=>{
  const {env,actions}=fixture();
  let list,items;
  await inspectEvents(env,new AbortController().signal,()=>{},(l,i)=>{list=l;items=i},async()=>{});
  assert.deepEqual(actions,['open','tab','close']);
  assert.match(list,/두번째 이벤트 · 알림 있음/);
  assert.equal(items,'첫 이벤트 · 강화석 × 3');
});
test('disabled and paid buttons skipped',()=>{
  const {env,root,claim}=fixture();
  root.activeInHierarchy=true;
  claim.button.interactable=false;
  assert.deepEqual(readClaims(env,root),[]);
  claim.button.interactable=true;
  claim.children.push(label('광고'));
  assert.deepEqual(readClaims(env,root),[]);
});
test('abort during load stops navigation',async()=>{
  const {env,actions}=fixture();
  const ctl=new AbortController();
  await assert.rejects(inspectEvents(env,ctl.signal,()=>{},()=>{},async()=>ctl.abort()),{name:'AbortError'});
  assert.deepEqual(actions,['open']);
});
