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
test('unreadable event counter permits one attempt only until reliable confirmation',async()=>{
  const {task,log,ratio}=fixture();ratio._components[0].string='5/5';await task.on();assert.deepEqual(log,['open','first','dig']);assert.equal(task.state().unconfirmed,1);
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
  assert.deepEqual(log,['open','first','dig']);
  assert.match(task.state().message,/1\/6 미확인/);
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
import {veinPoints} from '../src/features/auto-service/vein.js';
function frame(xs,badge=true) {
  const width=600,height=800,data=new Uint8ClampedArray(width*height*4);
  data.fill(205);
  for(const cx of xs){
    for(let y=-25;y<=25;y++)for(let x=-25;x<=25;x++){
      if(badge&&Math.hypot(x-17,y+17)<6){data.set([236,66,18,255],((590+y)*width+cx+x)*4);continue;}
      if(Math.hypot(x,y)>25)continue;
      let rgb=[45,46,55];
      if(x>=-5&&x<=4&&y>=-20&&y<=-2)rgb=[254,206,36];
      if(x>=-16&&x<=-5&&y>=-3&&y<12)rgb=[33,144,249];
      if(x>=9&&x<=17&&y>=2&&y<9)rgb=[234,130,27];
      data.set([...rgb,255],((590+y)*width+cx+x)*4);
    }
  }
  return {width,height,data};
}
test('visual search distinguishes a single ore icon from missing and ambiguous matches',()=>{
  assert.equal(veinPoints(frame([])).length,0);
  assert.equal(veinPoints(frame([150,350])).length,2);
  const p=veinPoints(frame([300]));
  assert.equal(p.length,1);
  assert.ok(Math.hypot(p[0].x-300,p[0].y-590)<10);
});
test('unknown component opens the list by canvas click; detects dedicated queue after dispatch',async()=>{
  const {env,act,log,task}=fixture(5);
  act._data.icon='notRecognised';
  const canvas={width:600,height:800,getBoundingClientRect:()=>({left:0,top:0,width:600,height:800})};
  env.document={querySelector:()=>canvas,createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>frame([300])})})};
  env.TOPWAR={clickCanvasRatio(x,y){assert.ok(Math.abs(x-.5)<.02&&Math.abs(y-.7375)<.02);act.onBtnClick();return true;}};
  await task.on();
  assert.deepEqual(log,['open','first','dig']);
  assert.equal(task.state().count,1);
});
test('already open list, no march HUD at all, reaches Move and Mine, then reads 1/6',async()=>{
  const {env,task,log,popup,list}=fixture(0);
  const scene=env.cc.director.getScene();
  scene.children[0].activeInHierarchy=false;
  scene.children[1].activeInHierarchy=false;
  list.activeInHierarchy=true;
  const event=popup.children[1].button.clickEvents[0], original=event.click;
  event.click=()=>{original();scene.children[1].activeInHierarchy=true;};
  await task.on();
  assert.deepEqual(log.slice(0,2),['first','dig']);
  assert.equal(task.state().count,2);
  assert.equal(task.state().used,2);
});
test('last available vein does not reopen list or click again',async()=>{
  const {task,list,log}=fixture(1);
  list.children.splice(3,2);
  await task.on();
  assert.deepEqual(log,['open','first','dig']);
  assert.equal(task.state().idle,true);
});
test('empty list closes without guild navigation',async()=>{
  const {task,list,log}=fixture(1);
  list.children.splice(3);
  await task.on();
  assert.deepEqual(log,['open']);
  assert.equal(list.activeInHierarchy,false);
});
test('guild control cannot be used as a mine entrance',async()=>{
  const {task,icon,log}=fixture(0);
  icon.name='GuildBtn';
  await task.on();
  assert.deepEqual(log,[]);
});
for(const badge of [false,true])test('no canvas clicks '+(badge?'over guild':'without red dot'),async()=>{
  const {task,act,env,log}=fixture(0);
  act._data.icon='unknown';
  const canvas={width:600,height:800,getBoundingClientRect:()=>({left:0,top:0,width:600,height:800})};
  env.document={querySelector:()=>canvas,createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>frame([300],badge)})})};
  env.TOPWAR={clickCanvasRatio(){log.push('bad-click');return true}};
  if(badge){
    env.cc.view={getVisibleSize:()=>({width:600,height:800})};
    const guild=button('길드',()=>log.push('guild'));guild.name='AllianceBtn';
    guild.getBoundingBoxToWorld=()=>({x:270,y:180,width:60,height:60});
    env.cc.director.getScene().children.push(guild);
  }
  await task.on();assert.deepEqual(log,[]);
  assert.match(task.state().message,badge?/길드 버튼 제외/:/광맥 알림 없음/);
});
