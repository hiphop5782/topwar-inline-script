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
function recovery(cost,mode){
  const f=fixture(),{panel,root,button}=f;
  let stamina=1,uses=0;
  const small={ItemId:600001,PropItem:{_itemCount:8},getShopItemType:()=>0};
  const p={ItemList:[{ItemId:600002},small],LabEnergy:{string:'1/331'},BtnUse:{active:true},
    OnUserItemClick(id){assert.equal(id,600001);p.CurrItemIndex=mode==='wrong'?0:1;},
    UseItem(){uses++;stamina+=10;p.LabEnergy.string=stamina+'/331';if(mode!=='stale')small.PropItem._itemCount--;},
    OnCloseClick(){root.children=[panel];}};
  const dialog={name:'BuyEnergyPanel',activeInHierarchy:true,getComponent:key=>key==='BuyEnergyPanel'?p:null};
  const claim=button('claim','onGetReward','일괄 수령',()=>panel.children=[]);
  panel.children=[{name:'cost',activeInHierarchy:true,_components:[{string:'임무 4개 완료 가능, 체력 '+cost+' 소모'}]},
    button('help','onAssist','일괄 지원',()=>{if(stamina<cost)root.children.push(dialog);else panel.children=[claim];})];
  return {...f,uses:()=>uses};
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
