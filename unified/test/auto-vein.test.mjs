import test from 'node:test';
import assert from 'node:assert/strict';
import {observeVein,createVeinTask,learnVeinIcon} from '../src/features/auto-service/vein.js';

function node(name,word='',...children){
  const n={name,activeInHierarchy:true,children,_components:word?[{string:word}]:[],
    getComponent(t){return t==='Button'?this.button:null}};
  for(const c of children)c.parent=n;
  return n;
}
function button(label,click){
  const n=node('btn','',node('label',label));
  n.button={clickEvents:[{handler:'onClick',click}]};
  return n;
}
function fixture(used=4){
  const log=[];
  const ratio=node('count',used+'/6');
  const toast=node('toast');
  const dialog=(name,...children)=>{
    const p=node(name,'',...children);
    p.activeInHierarchy=false;
    p._components.push({ownerDialogFrame:{},close(){p.activeInHierarchy=false;toast._components=[];}});
    return p;
  };
  let selected;
  const popup=dialog('MinePop',node('name','BU 님이 발견한 광맥'),button('채굴하기',()=>{
    log.push('dig');
    if(selected==='short')toast._components=[{string:'행군 불가! 광맥 잔여시간 부족'}];
    else {ratio._components[0].string=(++used)+'/6';popup.activeInHierarchy=false;}
  }));
  const row=(id,time)=>node('item','',node('name',id),node('timer','카운트다운:'+time),node('state','채굴 가능'),
    button('이동',()=>{log.push(id);selected=id;list.activeInHierarchy=false;popup.activeInHierarchy=true;}));
  const list=dialog('MinePanel',node('title','초능력 광맥'),node('tab','월드 광맥'),node('tab','내 광맥'),
    row('ok','00:04:00'),row('short','01:44:54'),row('first','01:57:33'));
  const icon=node('icon');
  const act={node:icon,_data:{icon:'EnigmaMine'},onBtnClick(){list.activeInHierarchy=true;log.push('open');}};
  icon._components.push(act);
  const scene=node('scene','',node('normal','행군 5/5'),node('event','',node('title','영역 보물찾기'),ratio),icon,list,popup,toast);
  const env={cc:{Button:'Button',Toggle:'Toggle',director:{getScene:()=>scene},
    js:{getClassName:c=>c===act?'NWorldUIActBtn':'Label'},
    Component:{EventHandler:{emitEvents:e=>e[0].click()}}},TOPWAR_NAV:{detect:()=>({state:'WORLD'})}};
  const task=createVeinTask(env,()=>false,undefined,async()=>{});
  return {task,env,ratio,log,act,list,popup,icon};
}
test('full regular marches do not block event; longest first, skip time error, stop at six',async()=>{
  const {task,log}=fixture();
  await task.on();
  assert.deepEqual(log,['open','first','dig','open','short','dig','open','ok','dig']);
  assert.equal(task.state().count,2);
  assert.equal(task.state().skipped,1);
  assert.equal(task.state().used,6);
});
test('six event slots occupied: no interaction',async()=>{
  const {task,log}=fixture(6);await task.on();assert.deepEqual(log,[]);
});
test('ambiguous event counter blocks dispatch',async()=>{
  const {task,log,ratio}=fixture();ratio._components[0].string='5/5';await task.on();assert.deepEqual(log,[]);
});
test('no repeat when march was not confirmed',async()=>{
  const {task,log,popup}=fixture();popup.children[1].button.clickEvents[0].click=()=>log.push('dig');
  await task.on();await task.on();
  assert.equal(task.state().unconfirmed,1);assert.deepEqual(log,['open','first','dig']);
});
test('user stop during list loading prevents dispatch',async()=>{
  const {env,log}=fixture();const task=createVeinTask(env,()=>false,undefined,async()=>task.off());
  await task.on();assert.deepEqual(log,['open']);
});
test('learn unrecognized activity icon only after actual mining list opens',async()=>{
  const {env,icon,act,task,log}=fixture(5);
  let scan,click;
  act._data.icon='mystery';
  icon.on=(_,cb)=>click=cb;env.setInterval=fn=>{scan=fn};env.clearInterval=()=>{};
  const stop=learnVeinIcon(env);scan();click();act.onBtnClick();scan();stop();
  const list=observeVein(env).panel;list.activeInHierarchy=false;
  await task.on();assert.equal(task.state().count,1);
});
test('explicit zero event slots in use allows mining even when regular marches are full',async()=>{
  const {task,log}=fixture(0);
  await task.on();
  assert.equal(task.state().used,2);
  assert.equal(task.state().skipped,1);
  assert.equal(log.filter(x=>x==='dig').length,3);
});
test('never confuse a normal 6/6 count with a missing treasure counter',async()=>{
  const {env,task,log}=fixture(0);
  const scene=env.cc.director.getScene();
  scene.children[0]._components[0].string='행군 6/6';
  scene.children[1].activeInHierarchy=false;
  await task.on();
  assert.deepEqual(log,[]);
  assert.match(task.state().message,/수량 미확인/);
});
test('hidden zero with a loaded march HUD tries only once when the event count stays hidden',async()=>{
  const {env,task,log}=fixture(0);
  const scene=env.cc.director.getScene();
  scene.children[0]._components.push({myMarchLabel:{string:'5/5'}});
  scene.children[1].activeInHierarchy=false;
  await task.on();await task.on();
  assert.deepEqual(log,['open','first','dig']);
  assert.equal(task.state().unconfirmed,1);
  assert.equal(task.state().count,0);
});
test('first dispatch reveals treasure status then remaining veins are processed',async()=>{
  const {env,task,log,popup}=fixture(0);
  const scene=env.cc.director.getScene();
  scene.children[0]._components.push({myMarchLabel:{string:'5/5'}});
  scene.children[1].activeInHierarchy=false;
  const event=popup.children[1].button.clickEvents[0], original=event.click;
  event.click=()=>{original();scene.children[1].activeInHierarchy=true;};
  await task.on();
  assert.equal(task.state().count,2);
  assert.equal(task.state().used,2);
  assert.equal(task.state().skipped,1);
});
