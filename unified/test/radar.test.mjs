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
  return {root,panel,button,clicks,task,env};
}
test('batch support, collect, dismiss reward, free boost, and repeat without manual missions',async()=>{
  const {task,root,panel,button,clicks}=fixture();
  const paid=button('boost','onBoost','신호 증강 10');
  const manual=button('radarTaskItem','onItemClick','완료');
  const popup={name:'RewardPanel',activeInHierarchy:true,children:[]};
  const notice={name:'notice',parent:popup,activeInHierarchy:true,_components:[{string:'클릭하여 계속 진행'}]};
  popup.children.push(notice);
  popup._components=[{ownerDialogFrame:{},string:'축하드립니다!',close(){root.children=[panel];}}];
  let batch=0;
  const free=button('boost','onBoost','신호 증강 무료',()=>{panel.children=[support,paid,manual];});
  const claim=button('claim','onGetReward','일괄 수령',()=>{
    panel.children=[++batch===1?free:paid,manual];
    root.children.push(popup);
  });
  const support=button('support','onSupport','일괄 지원',()=>panel.children=[claim,manual]);
  panel.children=[support,free,manual];
  await task.on();
  assert.deepEqual(clicks,['onRadarClick','onSupport','onGetReward','onBoost','onSupport','onGetReward']);
  assert.equal(task.state().enabled,false);
  assert.equal(task.state().count,5);
});
test('no duplicate action if receipt stays unchanged',async()=>{
  const {task,panel,button,clicks}=fixture();
  panel.children=[button('claim','onGetReward','일괄 수령')];
  await task.on();
  assert.equal(clicks.length,2);
  assert.equal(task.state().count,0);
  assert.equal(task.state().unconfirmed,1);
});
test('exclude paid boosts, manual missions, unrelated rewards and dispatch',async()=>{
  const {task,panel,button,clicks,root}=fixture();
  root.children=[panel,button('mail','onGetReward','일괄 수령')];
  panel.children=[button('boost','onRefresh','신호 증강 10'),button('march','onAttack','출정'),
    button('radarMissionItem','onComplete','완료'),button('boost','onRefresh','신호 증강 무료 10')];
  await task.on();
  assert.deepEqual(clicks,[]);
});
test('manual stop while opening radar stops subsequent actions',async()=>{
  const {task,panel,button,clicks}=fixture();
  panel.children=[button('claim','onGetReward','일괄 수령')];
  const pending=task.on();task.off();await pending;
  assert.deepEqual(clicks,['onRadarClick']);
});
test('ambiguous entrances cause no click',async()=>{
  const {task,root,button,clicks}=fixture();
  root.children.push(button('radar','onRadarClick','레이더'));
  await task.on();assert.deepEqual(clicks,[]);
});
function recovery(cost,mode,enabled=true){
  const f=fixture(),{panel,root,button}=f;
  let stamina=1,uses=0;
  const small={ItemId:mode==='flower'?700003:600001,PropItem:{_itemCount:8},getShopItemType:()=>mode==='shop'?1:0};
  const p={ItemList:[{ItemId:600002},small],LabEnergy:{string:'1/331'},BtnUse:{active:true},
    OnUserItemClick(id){assert.equal(id,small.ItemId);p.CurrItemIndex=mode==='wrong'?0:1;},
    UseItem(){uses++;stamina+=mode==='flower'?30:10;p.LabEnergy.string=stamina+'/331';if(mode!=='stale')small.PropItem._itemCount--;},
    OnCloseClick(){root.children=[panel];}};
  const dialog={name:'BuyEnergyPanel',activeInHierarchy:true,getComponent:key=>key==='BuyEnergyPanel'?p:null};
  const claim=button('claim','onGetReward','일괄 수령',()=>panel.children=[]);
  panel.children=[{name:'cost',activeInHierarchy:true,_components:[{string:'임무 4개 완료 가능, 체력 '+cost+' 소모'}]},
    button('help','onAssist','일괄 지원',()=>{if(stamina<cost)root.children.push(dialog);else panel.children=[claim];})];
  return {...f,task:createRadarTask(f.env,()=>false,async()=>{},()=>enabled),uses:()=>uses};
}
for(const [cost,mode,expected] of [[20,'ok',2],[50,'ok',3],[20,'wrong',0],[20,'stale',1]]){
  test('owned small potions only: '+cost+' '+mode,async()=>{
    const f=recovery(cost,mode);
    await f.task.on();
    assert.equal(f.uses(),expected);
    assert.equal(f.clicks.includes('onGetReward'),cost===20&&mode==='ok');
    assert.equal(f.task.state().enabled,false);
  });
}

test('existing recovery window is never used',async()=>{
  const f=fixture();
  f.root.children=[{name:'BuyEnergyPanel',activeInHierarchy:true,getComponent:key=>key==='BuyEnergyPanel'?{ItemList:[]}:null}];
  await f.task.on();
  assert.equal(f.task.state().potions,0);
  assert.deepEqual(f.clicks,[]);
});
test('initial collection then support then collection before stopping',async()=>{
  const {root,panel,button,clicks,task}=fixture();
  root.children=[panel];
  const last=button('claim','onClaim','일괄 수령',()=>panel.children=[]);
  const help=button('support','onHelp','일괄 지원',()=>panel.children=[last]);
  panel.children=[button('claim','onClaim','일괄 수령',()=>panel.children=[help])];
  await task.on();
  assert.deepEqual(clicks,['onClaim','onHelp','onClaim']);
});

test('rewardOutPanel arrives before continue text and radar updates after closing',async()=>{
  const {root,panel,button,clicks,env}=fixture();
  panel.name='RadarMainPrefabNew2';
  panel._components=[{ownerDialogFrame:{}}];
  const last=button('btnreward','onClickGetAllReward','일괄수령',()=>panel.children=[]);
  const support=button('btnreward','onSupport','일괄지원',()=>panel.children=[last]);
  let delay=0;
  const popup={name:'rewardOutPanel',activeInHierarchy:true,children:[],_components:[
    {ownerDialogFrame:{},close(){root.children=[panel];delay=6;clicks.push('close');}}]};
  root.children=[panel];
  panel.children=[button('btnreward','onClickGetAllReward','일괄수령',()=>root.children.push(popup)),
    button('scanBtn','scanClick','10 신호증강')];
  const task=createRadarTask(env,()=>false,async()=>{
    if(delay&&!--delay)panel.children=[support];
  });
  await task.on();
  assert.deepEqual(clicks,['onClickGetAllReward','close','onSupport','onClickGetAllReward'],task.state().message);
});
test('reward prompt without text title can be tapped on the real panel',async()=>{
  const {root,panel,button,clicks,env,task}=fixture();
  const popup={name:'rewardOutPanel',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],children:[
    {name:'prompt',activeInHierarchy:true,_components:[{string:'클릭하여 계속 진행'}],
      getBoundingBoxToWorld:()=>({x:20,y:5,width:60,height:10})}]};
  env.cc.view={getVisibleSize:()=>({width:100,height:100})};
  env.TOPWAR={clickCanvasRatio(x,y){clicks.push([x,y]);root.children=[panel];panel.children=[];return true;}};
  root.children=[panel];
  panel.children=[button('btnreward','onClickGetAllReward','일괄수령',()=>root.children.push(popup))];
  await task.on();
  assert.deepEqual(clicks,['onClickGetAllReward',[0.5,0.9]]);
});
test('window without a close action blocks radar',async()=>{
  const {root,panel,clicks,task}=fixture();
  root.children=[panel,{name:'other',activeInHierarchy:true,_components:[{ownerDialogFrame:{},confirm(){clicks.push('bad');}}]}];
  await task.on();
  assert.deepEqual(clicks,[]);
  assert.match(task.state().message,/다른 창/);
});
test('touch-only radar icon uses its current location',async()=>{
  const {root,panel,clicks,env,task}=fixture();
  root.children=[{name:'icon',activeInHierarchy:true,_touchListener:{},_components:[{spriteFrame:{_name:'btn_radar'}}],
    getBoundingBoxToWorld:()=>({x:10,y:10,width:20,height:20})}];
  env.cc.view={getVisibleSize:()=>({width:100,height:100})};
  env.TOPWAR={clickCanvasRatio(x,y){clicks.push([x,y]);root.children=[panel];return true;}};
  await task.on();
  assert.deepEqual(clicks,[[0.2,0.8]]);
});

for(const timer of ['신규임무:00:04:02','5성임무시작까지:00:47:05','']){
  test('empty radar closes once and stops without waiting for '+timer,async()=>{
    const {root,panel,button,clicks,env}=fixture();
    panel.name='RadarMainPrefabNew2';root.children=[panel];
    panel.children=[button('timer','noop',timer),button('empty','noop','임무0개완료가능,체력0소모'),
      button('scanBtn','scanClick','10 신호증강'),button('btnhelp','onStartAllClick','일괄지원'),
      button('1099006','itemClick',''),button('CLOSE','close','',()=>root.children=[])];
    let elapsed=0;
    const task=createRadarTask(env,()=>false,async ms=>{elapsed+=ms;});
    await task.on();
    assert.deepEqual(clicks,['close']);assert.ok(elapsed<3000);
    assert.equal(task.state().enabled,false);assert.match(task.state().message,/레이더 종료/);
  });
}
test('manual stop during final check leaves radar open',async()=>{
  const {root,panel,button,clicks,env}=fixture();
  root.children=[panel];panel.children=[button('timer','noop','신규임무:00:00:05'),button('CLOSE','close','')];
  const task=createRadarTask(env,()=>false,async ms=>{if(ms===500)task.off('직접 중지');});
  await task.on();assert.deepEqual(clicks,[]);assert.equal(task.state().message,'직접 중지');
});

test('only verified yellow item gets individual support',async()=>{
  const {root,panel,button,clicks,task}=fixture();root.children=[panel];
  const yellow=button('1099008','itemClick','',()=>{
    root.children.push({name:'RadarDetailPanel',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
      children:[button('help','onHelpClick','지원',()=>{root.children=[panel];panel.children=[];})]});
  });
  yellow._components.push({spriteFrame:{name:'radar_yellow'}});
  panel.children=[button('3146','itemClick',''),yellow];
  await task.on();assert.deepEqual(clicks,['itemClick','onHelpClick']);assert.equal(task.state().count,1);
});
test('live detail diagnostic and no purchase on ambiguous yellow item',async()=>{
  const {root,panel,button,clicks,task}=fixture();root.children=[panel];
  const yellow=button('1099006','itemClick','',()=>{
    root.children.push({name:'RadarDetailPanel',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
      children:[button('buy','buyReward','구매')]});
  });
  yellow._components.push({_data:{color:'yellow'}});
  panel.children=[yellow];await task.on();assert.deepEqual(clicks,['itemClick']);
  assert.match(task.diagnostic(),/buyReward/);
  root.children[1].children=[button('go','onDispatch','출정')];
  assert.match(task.diagnostic(),/onDispatch/);
});

test('claim late reward before closing radar',async()=>{
  const {env,root,panel,button,clicks}=fixture();root.children=[panel];
  panel.children=[button('timer','noop','신규임무:00:02:20'),button('CLOSE','close','',()=>root.children=[])];
  let late=true;
  const task=createRadarTask(env,()=>false,async ms=>{
    if(ms===500&&late){late=false;panel.children.push(button('btnreward','onClickGetAllReward','',()=>panel.children.pop()));}
  });
  await task.on();assert.deepEqual(clicks,['onClickGetAllReward','close']);
});
test('stuck radar window is reported without repeated clicks',async()=>{
  const {root,panel,button,clicks,task}=fixture();root.children=[panel];
  panel.children=[button('timer','noop','신규임무:00:01:00'),button('CLOSE','close','')];
  await task.on();assert.deepEqual(clicks,['close']);assert.match(task.state().message,/닫힘 미확인/);
});
test('verified remnant task moves once without attacking or claiming a reward preview',async()=>{
 const {root,button,panel,clicks,task}=fixture();
 const detail={name:'RadarTaskPrefab',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
   children:[button('title','noop','암흑군단잔재'),button('state','noop','시작하지않음'),
     button('rewardNode','onClickRadarStoryGatherRewardNode',''),
     button('BtnBuild','taskClick','이동',()=>root.children=[button('attack','attackClick','공격')])]};
 const item=button('1099008','itemClick','',()=>root.children.push(detail));
 item._components.push({_data:{state:0},spriteFrame:{name:'radarevent_monster_old'}});
 root.children=[panel];panel.children=[item];await task.on();
 assert.deepEqual(clicks,['itemClick','taskClick']);assert.equal(task.state().count,0);
 assert.match(task.state().diagnostic,/attackClick/);
 root.children=[panel,detail];await task.on();
 assert.deepEqual(clicks,['itemClick','taskClick','taskClick']);
});

test('visible base radar entry is ignored until WORLD and buttons are read again',async()=>{
 const {env,root,button,panel,clicks,task}=fixture();
 let screen='BASE';
 env.TOPWAR_NAV={detect:()=>({state:screen}),goto:async target=>{
   assert.equal(target,'WORLD');assert.deepEqual(clicks,[]);
   screen='WORLD';
   root.children=[button('btnRadar','onOpenRadar','레이더',()=>root.children=[panel])];
   return {ok:true};
 }};
 await task.on();assert.deepEqual(clicks,['onOpenRadar']);
});
test('radar never clicks after false arrival or cancellation during world navigation',async()=>{
 for(const stop of [false,true]){
   const {env,clicks,task}=fixture();
   env.TOPWAR_NAV={detect:()=>({state:'WORLD_MINIMAP'}),goto:async()=>{
     if(stop)task.off('직접 중지');
     return {ok:true};
   }};
   await task.on();assert.deepEqual(clicks,[]);
   assert.match(task.state().message,stop?/직접 중지/:/진입 미확인/);
 }
});

function storyCase(title,mode='preset',f=fixture(),afterClaim=()=>{}){
  const {root,env,button,panel,clicks}=f;
  const node=(name,children=[],_components=[])=>({name,children,_components,activeInHierarchy:true});
  const queue={myMarchLabel:{string:'0/5'},cells:[]},hud=node('march',[],[queue]);
  let away=0,done=false;
  const reopen=button('btnRadar','onRadarClick','레이더',()=>{
    assert.equal(queue.cells.length,0);
    root.children=[panel,hud];
    panel.children=[button('btnreward','onClickGetAllReward','일괄수령',()=>{panel.children=[];done=true;afterClaim();})];
  });
  const launch=()=>{
    queue.myMarchLabel.string='1/5';
    queue.cells=[{node:node('cell'),_marchId:'new'}];
    root.children=[hud,reopen];
  };
  const fight=button('fight','StartFight','출전',launch);
  const quick=button('quickArmyNode','onClick','빠른 출전',()=>{if(mode==='direct')launch();});
  const preset=node('6',mode==='preset'?[]:[node('inUse')]);
  preset.getChildByName=()=>node('normal');
  const battle=node(title==='암흑군단보루'?'BattlePanel':'BattleEmPanel',[preset,quick,fight]);
  env.cc.js={getClassName:c=>c.type};
  const comp={type:'BattleEmPanel',node:battle,presetMarchBtnList:[preset],_PresetMarchNum:0,
    onPresetMarchBtnClick(){clicks.push('preset7');this._PresetMarchNum=6;},
    fightNode:fight,getBattleParams:()=>({armyListNew:[{armyNum:100}]})};
  battle._components=[comp];
  const fort=title==='암흑군단보루';
  const attack=button(fort?'attackBtn':'btnAttack',fort?'onAttackNormalMonster':'onBtnClickAtack','공격',()=>root.children=[battle,hud]);
  const event=attack.getComponent().clickEvents[0];
  event.customEventData='0';attack.getComponent=()=>({clickEvents:[event]});
  const rally=button('btnRally','onBtnClickAtack','집결',()=>{throw Error('rally');});
  const enemy=node(fort?'NWorldMapAssemblyEnemyComponent':'NWorldMapEnemy',[rally,attack], [{ownerDialogFrame:{},string:title}]);
  if(fort){
    for(const btn of [rally,attack]){
      btn._components.unshift({string:'-10'});
      const e=btn.getComponent().clickEvents[0];
      e.customEventData='0';
      btn.getComponent=()=>({clickEvents:[e]});
    }
    rally.name='Btn';
  }
  const detail=node('RadarTaskPrefab',[node('title',[],[{string:title}]),
    button('BtnBuild','taskClick',title==='구조임무'?'구조':'이동',()=>{
      root.children=title==='구조임무'?[reopen]:[enemy,hud];
    })],[{ownerDialogFrame:{}}]);
  const item=button(fort?'3147':'1099006','itemClick','',()=>root.children.push(detail));
  item._components.push({_data:{state:0},spriteFrame:{name:fort?'radar_ring_task_3_old':'radarevent_monster_old'}});
  panel.children=[item];root.children=[panel,hud];
  const task=createRadarTask(env,()=>false,async ms=>{
    if(ms===1000&&queue.cells.length&&++away===3){
      queue.cells=[];queue.myMarchLabel.string='0/5';
    }
  });
  return {...f,task,queue,enemy,battle,done:()=>done,away:()=>away};
}
for(const [title,mode] of [['암흑군단잔재','preset'],['암흑군단보루','quick'],['암흑군단보루','direct']]){
  test('radar '+title+' '+mode+' waits for return and reopens radar',async()=>{
    const f=storyCase(title,mode);await f.task.on();
    assert.deepEqual(f.clicks,['itemClick','taskClick',title==='암흑군단보루'?'onAttackNormalMonster':'onBtnClickAtack',mode==='preset'?'preset7':'onClick',
      ...(mode==='direct'?[]:['StartFight']),'onRadarClick','onClickGetAllReward'],f.task.state().message);
    assert.equal(f.away(),3);assert.ok(f.done());
  });
}
test('rescue uses no normal march',async()=>{
  const f=storyCase('구조임무');await f.task.on();
  assert.deepEqual(f.clicks,['itemClick','taskClick','onRadarClick','onClickGetAllReward']);
  assert.ok(f.done());
});
test('stronghold with only rally does not dispatch',async()=>{
  const f=storyCase('암흑군단보루');f.enemy.children.pop();await f.task.on();
  assert.deepEqual(f.clicks,['itemClick','taskClick']);assert.match(f.task.state().message,/일반 공격 버튼 미확인/);
});
test('no march slot does not recall others',async()=>{
  const f=storyCase('암흑군단잔재');
  f.queue.myMarchLabel.string='1/1';f.queue.cells=[{node:{activeInHierarchy:true},_marchId:'old'}];
  await f.task.on();assert.deepEqual(f.clicks,['itemClick','taskClick']);assert.match(f.task.state().message,/빈 대열/);
});

test('rescue then remnant then stronghold, reenter for all three rewards',async()=>{
  const f=fixture(), order=[];
  const stage=(name,mode,next)=>storyCase(name,mode,f,()=>{order.push(name);next?.()});
  stage('구조임무','preset',()=>stage('암흑군단잔재','preset',()=>stage('암흑군단보루','quick')));
  let elapsed=0;
  const task=createRadarTask(f.env,()=>false,async ms=>{
    if(ms!==1000)return;
    const queue=f.root.children.flatMap(n=>n._components||[]).find(c=>c.myMarchLabel);
    if(queue?.cells.length&&++elapsed%2===0){queue.cells=[];queue.myMarchLabel.string='0/5';}
  });
  await task.on();
  assert.deepEqual(order,['구조임무','암흑군단잔재','암흑군단보루'],task.state().message);
  assert.equal(f.clicks.filter(c=>c==='onRadarClick').length,3);
  assert.equal(f.clicks.filter(c=>c==='StartFight').length,2);
});
test('stop while waiting for return prevents further clicks',async()=>{
  const f=storyCase('암흑군단잔재');
  const task=createRadarTask(f.env,()=>false,async ms=>{if(ms===1000)task.off('수동 중지')});
  await task.on();assert.equal(task.state().message,'수동 중지');
  assert.equal(f.clicks.at(-1),'StartFight');
});

test('late radar buttons and timer load after main frame, no premature exit',async()=>{
 const {env,root,button,panel,clicks}=fixture();
 panel.name='RadarMainPrefabNew2';
 let elapsed=0;
 const task=createRadarTask(env,()=>false,async ms=>{
   if(!root.children.includes(panel))return;
   elapsed+=ms;
   if(elapsed>=3100)panel.children=[button('CLOSE','close','',()=>root.children=[]),button('timer','noop','5성임무시작까지:00:32:24'),
     button('empty','noop','임무0개완료가능,체력0소모'),button('btnhelp','onStartAllClick','일괄지원')];
 });
 await task.on();assert.match(task.state().message,/레이더 종료/);assert.deepEqual(clicks,['onRadarClick','close']);
});
test('world boss is not a radar window or entrance; state 1 ring 3 opens for completion',async()=>{
 const {root,panel,button,task,clicks}=fixture();
 const boss=button('PrefabBossRadar','onRadarClick','');
 boss._components.push({type:'WorldRadarEnemyNode'});
 root.children.push(boss);
 const item=button('3147','itemClick','',()=>{
   root.children.push({name:'RadarTaskPrefab',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
     children:[button('title','noop','암흑군단잔재'),button('BtnBuild','taskClick','완료',()=>{
       root.children=[panel];panel.children=[];
     })]});
 });
 item._components.push({_data:{state:1},spriteFrame:{name:'radar_ring_task_3_old'}});
 panel.children=[item];await task.on();
 assert.deepEqual(clicks,['onRadarClick','itemClick','taskClick']);
});
test('stop while waiting for radar contents prevents a late click',async()=>{
 const {env,panel,root,clicks,button}=fixture();root.children=[panel];
 let elapsed=0;
 const task=createRadarTask(env,()=>false,async ms=>{
   elapsed+=ms;
   if(elapsed>=1000){task.off('직접 중지');panel.children=[button('claim','onGetReward','일괄수령')];}
 });
 await task.on();assert.deepEqual(clicks,[]);assert.equal(task.state().message,'직접 중지');
});

test('fortress refuses a mislabeled or ambiguous attack even with event data 0',async()=>{
  for(const change of [
    a=>a.getComponent().clickEvents[0].handler='onBtnClickAtack',
    a=>a._components[1].string='집결',
    a=>a.name='Btn',
    (a,enemy)=>enemy.children.push({...a})
  ]){
    const f=storyCase('암흑군단보루');change(f.enemy.children[1],f.enemy);
    await f.task.on();assert.deepEqual(f.clicks,['itemClick','taskClick']);
  }
});

test('fortress attack survives extra dialog components and a combined stamina label',async()=>{
  for(const combined of [false,true]){
    const f=storyCase('암흑군단보루');
    const attack=f.enemy.children[1];
    if(combined)attack._components=[{string:'-10 공격'}];
    else f.enemy.children.push({name:'WorldWidget',activeInHierarchy:true,children:[],_components:[{ownerDialogFrame:{}}]});
    await f.task.on();
    assert.equal(f.clicks.filter(x=>x==='onAttackNormalMonster').length,1,f.task.state().message);
    assert.ok(!f.clicks.includes('onBtnClickAtack'));
    assert.ok(f.done());
  }
});
test('fortress with two attack controls never dispatches and reports ambiguity',async()=>{
  const f=storyCase('암흑군단보루');
  f.enemy.children.push({...f.enemy.children[1]});
  await f.task.on();
  assert.deepEqual(f.clicks,['itemClick','taskClick']);
  assert.match(f.task.state().diagnostic,/일반 공격 2개/);
});

for(const resume of [false,true]){
  test('delayed radar support waits for nine rewards without resending, resume='+resume,async()=>{
    const {env,root,panel,button,clicks}=fixture();
    const helping=button('btnhelping','onStartAllClick','지원중');
    const timer=button('timer','noop','신규임무:00:35:42');
    const start=button('btnhelp','onStartAllClick','일괄지원',()=>panel.children=[helping,timer]);
    root.children=[panel];panel.name='RadarMainPrefabNew2';panel.children=resume?[helping,timer]:[start];
    let elapsed=0,shown=false;
    const task=createRadarTask(env,()=>false,async ms=>{
      if(!panel.children.includes(helping)||shown)return;
      elapsed+=ms;
      if(elapsed>=15000){
        shown=true;
        const updated={...panel,children:[button('count','noop','임무보상9개수령가능'),
          button('btnreward','onClickGetAllReward','일괄수령',()=>updated.children=[])]};
        root.children=[updated];
      }
    });
    await task.on();
    assert.deepEqual(clicks,resume?['onClickGetAllReward']:['onStartAllClick','onClickGetAllReward']);
    assert.equal(task.state().unconfirmed,0);
  });
}
test('manual stop during support wait never claims or resends',async()=>{
  const {env,root,panel,button,clicks}=fixture();root.children=[panel];
  panel.children=[button('btnhelping','onStartAllClick','지원중')];
  let elapsed=0;
  const task=createRadarTask(env,()=>false,async ms=>{
    if((elapsed+=ms)>8500)task.off('사용자 중지');
  });
  await task.on();assert.equal(task.state().message,'사용자 중지');assert.deepEqual(clicks,[]);
});

test('world rescue uses only the verified 10 stamina rescue action and returns to radar',async()=>{
  for(const mode of ['split','joined','wrongTitle','attack','duplicate','wrongData']){
    const f=fixture(),{root,panel,button,clicks,task}=f;
    const node=(name,children=[],string='')=>({name,children,activeInHierarchy:true,_components:[{string}]});
    const open=button('btnRadar','onRadarClick','레이더',()=>{
      root.children=[panel];
      panel.children=[button('btnreward','onClickGetAllReward','일괄수령',()=>panel.children=[])];
    });
    const btn=button('Btn','attackClick',mode==='joined'?'10 구조하기':'10',()=>root.children=[open]);
    if(mode!=='joined')btn.children=[node('caption',[],mode==='attack'?'공격':'구조하기')];
    const e=btn.getComponent().clickEvents[0];e.customEventData=mode==='wrongData'?'1':'0';
    btn.getComponent=()=>({clickEvents:[e]});
    const enemy=node('prefabWorldUIRadarEnemy',[btn,button('PropItem','Click_ShowDeatil','10')],mode==='wrongTitle'?'보루':'구조 임무');
    if(mode==='duplicate')enemy.children.push({...btn});
    const detail=node('RadarTaskPrefab',[button('BtnBuild','taskClick','이동',()=>root.children=[enemy])],'구조 임무');
    root.children=[panel,detail];
    await task.on();
    assert.deepEqual(clicks,['split','joined'].includes(mode)?['taskClick','attackClick','onRadarClick','onClickGetAllReward']:['taskClick'],mode);
  }
});

test('radar batch button identities take priority across languages',async()=>{
  for(const [help,claim] of [['Help all','Claim all'],['一括支援','一括受取'],['','']]){
    const {root,panel,button,clicks,task}=fixture();
    root.children=[panel];
    const decoy=button('other','unknown','일괄지원');
    const reward=button('btnreward','onClickGetAllReward',claim,()=>panel.children=[]);
    panel.children=[decoy,button('btnhelp','onStartAllClick',help,()=>panel.children=[reward])];
    await task.on();
    assert.deepEqual(clicks,['onStartAllClick','onClickGetAllReward']);
  }
});

test('resume active rescue beneath reward overlay without moving again',async()=>{
  const {env,root,panel,button,clicks}=fixture();panel.name='RadarMainPrefabNew2';
  const item=button('3145','itemClick','');
  item._components.push({_data:{state:1},spriteFrame:{name:'radar_ring_task_2_old'}});
  panel.children=[item];
  const layer=(name,children)=>({name,children,activeInHierarchy:true,_components:[{ownerDialogFrame:{}}]});
  const detail=layer('RadarTaskPrefab',[button('BtnBuild','taskClick','Move'),
    button('close','close','',()=>root.children=[panel])]);
  const popup=layer('rewardOutPanel',[button('closeNode','onMaskCloseClick','',()=>root.children=[panel,detail])]);
  root.children=[panel,detail,popup];
  let cycles=0;
  const task=createRadarTask(env,()=>false,async ms=>{
    if(ms===2000&&++cycles===3)panel.children=[button('btnreward','onClickGetAllReward','Claim all',()=>panel.children=[])];
  });
  await task.on();
  assert.deepEqual(clicks,['onMaskCloseClick','close','onClickGetAllReward']);
  assert.equal(cycles,3);
});

test('unchecked refill stops without using stamina items',async()=>{
  const f=recovery(20,'ok',false);
  await f.task.on();
  assert.equal(f.uses(),0);assert.match(f.task.state().message,/자동보충 꺼짐/);
});
test('red fortress is not opened',async()=>{
  const f=storyCase('암흑군단보루');
  f.panel.children[0]._components.push({color:'red'});
  await f.task.on();assert.deepEqual(f.clicks,[]);
});

test('stamina recovery skips purchases and falls back to an owned flower',async()=>{
  for(const mode of ['shop','flower']){
    const f=recovery(20,mode);await f.task.on();
    assert.equal(f.uses(),mode==='shop'?0:1);
  }
});
test('resume at an ongoing fortress and claim when ready without a second attack',async()=>{
  const {root,panel,button,clicks,task}=fixture();
  let opens=0;
  const item=button('9999','itemClick','',()=>{
    const waiting=++opens===1;
    root.children.push({name:'RadarTaskPrefab',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
      children:[button('title','noop','암흑군단보루'),button('status','noop',waiting?'진행 중':''),
        button('close','close','',()=>root.children=[panel]),
        button('BtnBuild','taskClick',waiting?'이동':'완료',()=>{root.children=[panel];panel.children=[];})]});
  });
  item._components.push({_data:{state:1},spriteFrame:{name:'radar_ring_task_3_old'}});
  panel.children=[item];root.children=[panel];await task.on();
  assert.deepEqual(clicks,['itemClick','close','itemClick','taskClick']);
});

test('fortress energy prompt retries only normal attack after verified refill',async()=>{
  for(const enabled of [false,true]){
    const f=storyCase('암흑군단보루');
    const attack=f.enemy.children[1].getComponent().clickEvents[0],enter=attack.run;
    const row={ItemId:600001,PropItem:{_itemCount:1},getShopItemType:()=>0};
    const energy={ItemList:[row],LabEnergy:{string:'0/331'},BtnUse:{active:true},
      OnUserItemClick(){this.CurrItemIndex=0;},
      UseItem(){row.PropItem._itemCount--;this.LabEnergy.string='10/331';},
      OnCloseClick(){f.root.children.pop();}};
    attack.run=()=>row.PropItem._itemCount===0?enter():f.root.children.push({
      name:'BuyEnergyPanel',activeInHierarchy:true,getComponent:key=>key==='BuyEnergyPanel'?energy:null});
    const task=createRadarTask(f.env,()=>false,async ms=>{
      if(ms===1000){f.queue.cells=[];f.queue.myMarchLabel.string='0/5';}
    },()=>enabled);
    await task.on();
    assert.equal(task.state().potions,Number(enabled),task.state().message);
    assert.equal(f.done(),enabled,task.state().message);
    assert.equal(f.clicks.includes('onBtnClickAtack'),false);
  }
});

test('radar closes chat before checking WORLD, including chat over an existing world',async()=>{
  for(const start of ['BASE','WORLD_MINIMAP','WORLD']){
    const {env,root,clicks}=fixture();
    let screen=start,closing=false;
    const chat={name:'overlay',activeInHierarchy:true,children:[],_components:[
      {type:'TLChatMainPrefab',closeClick(){closing=true;clicks.push('close');}}]};
    root.children.push(chat);
    env.cc.js={getClassName:c=>c.type};
    env.TOPWAR_NAV={detect:()=>({state:screen}),goto:async target=>{
      assert.ok(!root.children.includes(chat));clicks.push(target);screen=target;return {ok:true};
    }};
    const task=createRadarTask(env,()=>false,async()=>{if(closing)root.children=root.children.filter(n=>n!==chat);});
    await task.on();
    assert.deepEqual(clicks,['close',...(start==='WORLD'?[]:['WORLD']),'onRadarClick']);
  }
});
test('stuck chat or stop while closing prevents navigation and radar input',async()=>{
  for(const stop of [true,false]){
    const {env,root,clicks}=fixture();
    root.children.push({name:'TLChatMainPrefab',activeInHierarchy:true,children:[],
      _components:[{closeClick(){clicks.push('close');}}]});
    env.TOPWAR_NAV={detect:()=>({state:'BASE'}),goto:async()=>clicks.push('goto')};
    const task=createRadarTask(env,()=>false,async()=>{if(stop)task.off('직접 중지');});
    await task.on();
    assert.deepEqual(clicks,['close']);
    assert.match(task.state().message,stop?/직접 중지/:/채팅창 닫힘 미확인/);
  }
});

test('yellow 3147 state=1 with Move is a spawned fortress, not proof of dispatch',async()=>{
  const f=storyCase('암흑군단보루','quick');
  const item=f.panel.children[0];
  item._components[1]._data.state=1;
  const event=item.getComponent().clickEvents[0],open=event.run;
  event.run=()=>{
    open();f.root.children.at(-1).children.push(f.button('status','noop','진행 중'));
  };
  item.getComponent=()=>({clickEvents:[event]});
  await f.task.on();
  assert.equal(f.done(),true,f.task.state().message);
  assert.equal(f.clicks.filter(x=>x==='onAttackNormalMonster').length,1);
  assert.equal(f.clicks.includes('onBtnClickAtack'),false);
});

test('fortress waits for BattleEmPanel on BattlePanel and selects preset 7',async()=>{
  const f=storyCase('암흑군단보루','preset');
  const components=f.battle._components;
  f.battle._components=[];
  let polls=0;
  const task=createRadarTask(f.env,()=>false,async ms=>{
    if(ms===250&&f.root.children.includes(f.battle)&&++polls===3)f.battle._components=components;
    if(ms===1000){f.queue.cells=[];f.queue.myMarchLabel.string='0/5';}
  });
  await task.on();
  assert.equal(f.done(),true,task.state().message);
  assert.equal(f.clicks.filter(x=>x==='preset7').length,1);
  assert.equal(f.clicks.filter(x=>x==='StartFight').length,1);
});
test('unrecognized battle container, extra battle or confirmation prevents launch',async()=>{
  for(const name of ['unknown','BattlePanel','ConfirmPanel']){
    const f=storyCase('암흑군단보루','quick');
    if(name==='unknown')f.battle._components=[];
    else f.battle.children.push({name,children:[],activeInHierarchy:true});
    await f.task.on();
    assert.deepEqual(f.clicks,['itemClick','taskClick','onAttackNormalMonster']);
    assert.equal(f.done(),false);
  }
});

test('radar maps troop buttons 1 through 8 to zero-based presets',async()=>{
  for(let i=1;i<=8;i++){
    const f=storyCase('암흑군단보루');
    const p=f.battle._components[0];
    p.presetMarchBtnList[0].name=String(i-1);
    p._PresetMarchNum=null;
    p.onPresetMarchBtnClick=()=>{p._PresetMarchNum=i-1;};
    f.task.selectTroop(i);
    await f.task.on();
    assert.equal(f.done(),true,f.task.state().message);
    assert.equal(f.clicks.includes('onClick'),false);
  }
});
test('direct quick works without presets and busy selected troop falls back to quick',async()=>{
  for(const value of ['quick',3]){
    const f=storyCase('암흑군단보루','quick');
    const p=f.battle._components[0];
    if(value==='quick')p.presetMarchBtnList=[];
    else p.presetMarchBtnList[0].name='2';
    f.task.selectTroop(value);
    await f.task.on();
    assert.equal(f.done(),true,f.task.state().message);
    assert.equal(f.clicks.filter(c=>c==='onClick').length,1);
  }
});

test('prefer exact radar HUD over event march cells and map objects, retry missed entry',async()=>{
 const {root,panel,button,clicks,task}=fixture();let attempts=0;
 root.children=[button('radarCell','btnClick',''),button('WorldRadarNode','onClick',''),
   button('btnradar','onClick','',()=>{if(++attempts===2)root.children=[panel]})];
 panel.children=[button('CLOSE','close','',()=>root.children=[]),button('timer','noop','신규임무:00:01:00')];
 await task.on();assert.deepEqual(clicks,['onClick','onClick','close']);
});
test('close stacked panels before entering WORLD without pressing confirm',async()=>{
 const {env,root,button,clicks,task}=fixture();let world=false;
 env.TOPWAR_NAV={detect:()=>({state:world?'WORLD':'BASE'}),goto:async()=>{clicks.push('world');world=true;return {ok:true}}};
 for(const name of ['ShopPanel','ConfirmPanel']){
   const layer={name,activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],children:[
     button('ok','buy',''),button('btnClose','onCloseClick','',()=>root.children=root.children.filter(n=>n!==layer))]};
   root.children.push(layer);
 }
 await task.on();assert.deepEqual(clicks,['onCloseClick','onCloseClick','world','onRadarClick']);
});
function rewardIcon(f,id,state=4,dot=true){
 const n=f.button(id,'itemClick','',()=>f.panel.children=f.panel.children.filter(x=>x!==n));
 n._components.push({_data:{state}});
 n.children=[{name:'dot',activeInHierarchy:dot,_components:[{spriteFrame:{name:'img_hongdian_firstChargeBenefitPanelNew'}}]}];
 return n;
}
test('no batch claim: use only completed items with active red dots, then close',async()=>{
 const f=fixture();const {panel,root,button,task,clicks}=f;root.children=[panel];
 panel.children=[rewardIcon(f,'99',0),rewardIcon(f,'98',4,false),rewardIcon(f,'97'),rewardIcon(f,'96'),
 button('CLOSE','close','',()=>root.children=[])];
 await task.on();assert.deepEqual(clicks,['itemClick','itemClick','close']);
 assert.equal(task.state().count,2);assert.deepEqual(panel.children.slice(0,2).map(x=>x.name),['99','98']);
});
test('batch support can lead to individual claims without btnreward',async()=>{
 const f=fixture();const {panel,root,button,task,clicks}=f;root.children=[panel];
 panel.children=[button('btnhelp','onStartAllClick','',()=>panel.children=[rewardIcon(f,'1099039')])];
 await task.on();assert.deepEqual(clicks,['onStartAllClick','itemClick']);assert.equal(task.state().count,2);
});
test('free scan can stay free, changed list proves success and unchanged list does not block missions',async()=>{
 for(const changed of [true,false]){
  const f=fixture();const {panel,root,button,task,clicks}=f;root.children=[panel];
  const mission=button('3145','itemClick','',()=>panel.children=[]);
  mission._components.push({spriteFrame:{name:'radar_ring_task_2_old'}});
  panel.children=[button('scanBtn','scanClick','무료 신호증강',()=>{if(changed)panel.children.push(button('1099006','itemClick',''));}),mission];
  await task.on();assert.deepEqual(clicks,['scanClick','itemClick']);assert.equal(task.state().unconfirmed,changed?0:1);
 }
});
test('scan checks active free marker and never clicks a priced control',async()=>{
 for(const [text,free] of [['신호증강 (무료)',true],['Free',true],['10 신호증강',false],['무료 10',false],['',false]]){
  const {panel,root,button,task,clicks}=fixture();root.children=[panel];
  panel.children=[button('scanBtn','scanClick',text,()=>panel.children=[])];
  await task.on();assert.deepEqual(clicks,free?['scanClick']:[]);
 }
});

test('single claim waits for delayed reward mask and completion update',async()=>{
 const f=fixture(),{root,panel,clicks,button,env}=f;
 const item=rewardIcon(f,'1099045');
 item.getComponent=()=>({clickEvents:[{handler:'itemClick',run(){}}]});
 panel.children=[item];root.children=[panel];
 let ticks=0;
 const task=createRadarTask(env,()=>false,async ms=>{
   if(ms===250&&clicks.includes('itemClick')&&++ticks===3)root.children.push({
     name:'rewardOutPanel',activeInHierarchy:true,_components:[{ownerDialogFrame:{}}],
     children:[button('closeNode','onMaskCloseClick','',()=>{root.children=[panel];panel.children=[];})]
   });
 });
 await task.on();
 assert.deepEqual(clicks,['itemClick','onMaskCloseClick']);assert.equal(task.state().count,1);
});
test('persistent dot without reward change never repeats or dispatches',async()=>{
 const f=fixture();const item=rewardIcon(f,'1099006');
 item.getComponent=()=>({clickEvents:[{handler:'itemClick',run(){}}]});
 f.root.children=[f.panel];f.panel.children=[item];await f.task.on();
 assert.deepEqual(f.clicks,['itemClick']);assert.equal(f.task.state().count,0);
 assert.match(f.task.diagnostic(),/dot=1/);
});
test('free scan uses normal canvas tap when a verified control has geometry',async()=>{
 const {root,panel,button,env,task,clicks}=fixture();
 const scan=button('scanBtn','scanClick','무료 신호증강');
 scan.getBoundingBoxToWorld=()=>({x:40,y:5,width:20,height:10});
 env.cc.view={getVisibleSize:()=>({width:100,height:100})};
 env.TOPWAR={clickCanvasRatio(x,y){clicks.push([x,y]);panel.children=[];return true;}};
 root.children=[panel];panel.children=[scan];await task.on();assert.deepEqual(clicks,[[0.5,0.9]]);
});

test('radar startup does not repeat world detection for each scene node',async()=>{
  for(const size of [100,5000]){
    const {env,root,clicks}=fixture();
    let probes=0;
    env.TOPWAR_NAV.detect=()=>{probes++;return {state:'WORLD'};};
    const group={name:'outerPanel',activeInHierarchy:true,children:[]};
    root.children.push(group);
    for(let i=0;i<size;i++)group.children.push({name:'tile',activeInHierarchy:true});
    const task=createRadarTask(env,()=>false,async()=>task.off('stop'));
    await task.on();
    assert.deepEqual(clicks,['onRadarClick']);
    assert.ok(probes<=4,'unexpected world detection count '+probes);
  }
});
test('nested popup is closed before its parent and HUD entry',async()=>{
  const {root,button,clicks,task}=fixture();
  const outer={name:'OuterPanel',activeInHierarchy:true,children:[]};
  const inner={name:'InnerPopup',activeInHierarchy:true,children:[]};
  inner.children=[button('close','close','',()=>outer.children.pop())];
  outer.children=[button('btnClose','onCloseClick','',()=>root.children.pop()),inner];
  root.children.push(outer);
  await task.on();
  assert.deepEqual(clicks,['close','onCloseClick','onRadarClick']);
});
