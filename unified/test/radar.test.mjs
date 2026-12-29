import test from 'node:test';
import assert from 'node:assert/strict';
import {createRadarTask} from '../src/features/auto-service/radar.js';

function fixture(){
  const clicks=[];
  const node=(name,children=[])=>({name,children,activeInHierarchy:true});
  const button=(name,handler,string,run=()=>{})=>({
    ...node(name),_components:[{string}],getComponent:()=>({clickEvents:[{handler,run}]})
  });
  const panel=node('RadarPanel');
  const root=node('world',[button('btnRadar','onRadarClick','레이더',()=>root.children=[panel])]);
  const env={TOPWAR_NAV:{detect:()=>({state:'WORLD'})},cc:{Button:'Button',director:{getScene:()=>root},
    Component:{EventHandler:{emitEvents([e]){clicks.push(e.handler);e.run();}}}}};
  const task=createRadarTask(env,()=>false,async()=>{});
  return {root,panel,button,clicks,task};
}
test('open radar, complete, then collect and stop',async()=>{
  const {task,panel,button,clicks}=fixture();
  const claim=button('claim','onGetReward','수령',()=>panel.children=[]);
  const finish=button('finish','onComplete','완료',()=>panel.children=[claim]);
  panel.children=[button('radarTaskItem','onItemClick','',()=>panel.children=[finish])];
  await task.on();
  assert.deepEqual(clicks,['onRadarClick','onItemClick','onComplete','onGetReward']);
  assert.equal(task.state().enabled,false);
  assert.equal(task.state().count,2);
});
test('no duplicate action if receipt stays unchanged',async()=>{
  const {task,panel,button,clicks}=fixture();
  panel.children=[button('claim','onGetReward','수령')];
  await task.on();
  assert.equal(clicks.length,2);
  assert.equal(task.state().count,0);
  assert.equal(task.state().unconfirmed,1);
});
test('exclude paid, dispatch, stamina and unrelated buttons',async()=>{
  const {task,panel,button,clicks,root}=fixture();
  root.children=[panel,button('mail','onGetReward','수령')];
  panel.children=[button('buy','onPurchase','수령'),button('march','onAttack','출정'),
    button('finish','onComplete','즉시 완료'),button('energy','onGetReward','체력 소모')];
  await task.on();
  assert.deepEqual(clicks,[]);
});
test('manual stop while opening radar stops subsequent actions',async()=>{
  const {task,panel,button,clicks}=fixture();
  panel.children=[button('claim','onGetReward','수령')];
  const pending=task.on();task.off();await pending;
  assert.deepEqual(clicks,['onRadarClick']);
});
test('ambiguous entrances cause no click',async()=>{
  const {task,root,button,clicks}=fixture();
  root.children.push(button('radar','onRadarClick','레이더'));
  await task.on();assert.deepEqual(clicks,[]);
});
