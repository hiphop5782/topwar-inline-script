import test from 'node:test';
import assert from 'node:assert/strict';
import { installDaily } from '../src/features/auto-service/daily.js';

function setup(t) {
  const el=()=>({style:{},append(){}});
  const doc=globalThis.document, timer=globalThis.setTimeout;
  globalThis.document={createElement:el};
  let later=()=>{};
  globalThis.setTimeout=fn=>{later();fn();};
  t.after(()=>{globalThis.document=doc;globalThis.setTimeout=timer;});
  const scene=[],calls=[],store=new Map();
  const env={localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    cc:{Button:'button',Toggle:'toggle',Sprite:'sprite',js:{getClassName:c=>c.type},
      Component:{EventHandler:{emitEvents(items,e){calls.push(items[0].handler);e.target.go();}}}},
    TOPWAR_NAV:{inspectAccountBasicInfo:async()=>({account:{uid:'123',server:'S 100'}}),
      detect:()=>({state:'WORLD'}),goto:async state=>{calls.push(state);if(state==='WORLD')scene.length=0;return {ok:true}}}};
  function add(name,parent,handler,go){
    const n={name,parent,go,children:[],_components:[],activeInHierarchy:true,getComponent(type){return this[type]}};
    if(handler)n.button={clickEvents:[{handler}]};
    (parent?.children||scene).push(n);
    return n;
  }
  const walk=n=>[n,...n.children.flatMap(walk)];
  const daily=installDaily(env,(_,root)=>root?walk(root):scene.flatMap(walk),[],{}, {},el());
  const task=name=>daily.extras.find(x=>x.name===name);
  return {add,task,calls,env,scene,daily,tick:f=>later=f};
}
for(const mode of ['sprite','label','ambiguous','unknown'])test('numbered guild menu '+mode,async t=>{
  const {add,task,env,calls,daily}=setup(t);
  const panel=add('AllianceMainPanelNew');
  panel._components.push({type:'AllianceMainPanel'});
  const content=add('content',add('view',panel));
  let clicked=null,text='';
  env.navigator={clipboard:{writeText:async value=>{text=value;}}};
  add('btnGuild',null,'openGuild',()=>assert.fail('already open'));
  for(const id of [12,10,11,9,8,14,7,6,5,4,3,2,1]){
    const item=add(String(id),content,'onAllianceFunctionClick',()=>{
      clicked=id;
      const root=add('AllianceTechPanel');
      const free=add('free',root,'onFreeDonateClick',()=>{free.button.interactable=false;});
      add('buy',root,'onDonateClick',()=>assert.fail());
    });
    item.button.clickEvents[0].customEventData=String(id);
    const icon=add('icon',item);
    icon.sprite={spriteFrame:{name:mode==='sprite'&&id===9?'icon_alliance_tech':'guild_menu_'+id}};
    const label=add('title',item);
    label._components.push({type:'cc.Label',string:mode==='label'&&id===14?'길드 과학 기술':mode==='ambiguous'&&id<3?'Alliance Tech':''});
  }
  const job=task('길드 과학 기부');await job.on();
  if(mode==='unknown'||mode==='ambiguous'){
    assert.deepEqual(calls,[]);
    await daily.errorControl(()=>'', 'test')[0].onclick();
    assert.match(text,/#12 arg=12.*guild_menu_12/);
    assert.match(text,/#1 arg=1 /);
  }else{
    assert.equal(clicked,mode==='label'?14:9);
    assert.deepEqual(calls,['onAllianceFunctionClick','onFreeDonateClick']);
  }
});
test('RightBottom guild icon does not trigger fast help or another onClick',async t=>{
  const {add,task,calls}=setup(t);
  const icon=add('btnAlliance',add('btnAlliance',add('RightBottom')));
  add('fastAllianceHelpBtn',icon,'fastAllianceHelpBtnClick',()=>assert.fail());
  add('btnAlliance',null,'onClick',()=>assert.fail());
  add('btnAlliance',icon,'onClick',()=>add('btnGuildTech',null,'onClick',()=>{
    const root=add('GuildTechPanel');
    const b=add('free',root,'onFreeDonateClick',()=>{b.button.interactable=false;});
  }));
  await task('길드 과학 기부').on();
  assert.deepEqual(calls,['onClick','onClick','onFreeDonateClick']);
});
test('guild tech via guild menu with no labels, free donation only',async t=>{
  const {add,task,calls}=setup(t);
  add('btnGuild',null,'openGuild',()=>{
    add('btnGuildScience',null,'onClick',()=>{
      const root=add('GuildSciencePanel');
      add('paid',root,'onDonateClick',()=>assert.fail());
      const button=add('free',root,'onFreeDonateClick',()=>{button.button.interactable=false;});
    });
  });
  const job=task('길드 과학 기부');
  await job.on();
  assert.equal(job.state().count,1);
  assert.deepEqual(calls,['openGuild','onClick','onFreeDonateClick']);
});
test('copy captures the failing scene even after the screen changes',async t=>{
  const {add,task,env,daily,scene}=setup(t);
  let text='';
  env.navigator={clipboard:{writeText:async v=>{text=v;}}};
  add('btnGuild',null,'openGuild',()=>add('unknownScience',null,'showTechMenu',()=>assert.fail()));
  await task('길드 과학 기부').on();
  scene.length=0;
  const [copy]=daily.errorControl(()=> '최근 로그','0.3.67');
  assert.equal(copy.textContent,'오류 내용 복사');
  await copy.onclick();
  assert.match(text,/과학 기술 입구 미확인/);
  assert.match(text,/unknownScience.*showTechMenu/);
  assert.match(text,/최근 로그/);
});

for(const [name,entrance,panel,h] of [
  ['길드 과학 기부','btnGuildTech','GuildTechPanel','onFreeDonateClick'],
  ['VIP 상자','btnVIP','VipMainPanel','onRewardClick'],
  ['장바구니','btnShop','ShopPanel','onFreeQuickExchangeClick'],
  ['일반 모집','btnRecruit','RecruitPanel','onNormalFreeRecruitClick'],
  ['스킬 모집','btnHeroRecruit','HeroRecruitPanel','onSkillFreeRecruitClick'],
  ['골드 수확','btnGoldHarvester','GoldHarvesterPanel','onFreeQuickHarvestClick']
])test(name+' waits for entry and action without label text',async t=>{
  const {add,calls,task,tick,env,scene}=setup(t);
  const anywhere=['길드 과학 기부','VIP 상자','장바구니'].includes(name);
  env.TOPWAR_NAV.closeSalePanelByName=async()=>{scene.length=0;};
  let entered=false,root;
  tick(()=>{
    if(!entered&&(anywhere||calls.includes('BASE'))){
      entered=true;
      add(entrance,null,'onClick',()=>{root=add(panel);});
    }else if(root&&!root.children.length){
      const parent=name==='VIP 상자'?add('rewardNode',root):root;
      if(parent!==root)add('redDot',parent);
      const btn=add('btnReward',parent,h,()=>{btn.button.interactable=false});
    }
  });
  const job=task(name);
  await job.on();
  assert.equal(job.state().count,1,job.state().message);
  assert.deepEqual(calls,[...(anywhere?[]:['BASE']),'onClick',h]);
  if(name==='장바구니'){await job.on();assert.equal(job.state().count,1);}
});
test('unknown exchange cost is held',async t=>{
  const {add,task,calls}=setup(t);
  add('exchange',add('ShopPanel'),'onQuickExchangeClick',()=>assert.fail());
  const job=task('장바구니');await job.on();
  assert.equal(job.state().failed,true);assert.deepEqual(calls,[]);
});
for(const name of ['길드 과학 기부','VIP 상자','장바구니'])test(name+' never relocates on missing entry',async t=>{
  const {task,calls,env}=setup(t);
  env.TOPWAR_NAV.detect=()=>({state:'WORLD'});
  await task(name).on();
  assert.deepEqual(calls,[]);
});
test('daily quest menu, delayed recruitment link and skill tab without text',async t=>{
  const {add,task,calls}=setup(t);
  add('DailyQuestNode')._components.push({type:'DailyQuestNodeComponent',showDailyQuest(){
    add('route',null,'openHeroRecruitPanel',()=>{
      const panel=add('RecruitPanel');
      const t=add('tabSkillRecruit',panel);
      t.toggle={checkEvents:[{handler:'onRecruitTabChange'}],check(){
        this.isChecked=true;
        const btn=add('free',panel,'onSkillFreeRecruitClick',()=>{btn.button.interactable=false;});
      }};
    });
  }});
  await task('스킬 모집').on();
  assert.deepEqual(calls,['BASE','openHeroRecruitPanel','onSkillFreeRecruitClick']);
});
test('unknown building never jumps and keeps purpose diagnostic',async t=>{
  const {add,task,daily,env}=setup(t);
  let text='';
  env.navigator={clipboard:{writeText:async v=>{text=v;}}};
  add('cell')._components.push({type:'openBuildingViewCell',_nowData:{purpose:28},jumpClick(){assert.fail();}});
  await task('골드 수확').on();
  await daily.errorControl(()=>'', 'test')[0].onclick();
  assert.match(text,/purpose=28/);
});
test('no click for duplicate buttons with different node names',async t=>{
  const {add,task,calls}=setup(t),root=add('RecruitPanel');
  for(const key of ['first','second'])add(key,root,'onSkillFreeRecruitClick',()=>assert.fail());
  const job=task('스킬 모집');await job.on();
  assert.equal(job.state().failed,true);assert.deepEqual(calls,[]);
});
test('cancellation during entrance wait stops navigation',async t=>{
  const {task,tick,calls}=setup(t),job=task('골드 수확');
  tick(()=>job.off());await job.on();
  assert.equal(job.state().enabled,false);assert.deepEqual(calls,[]);
});
test('decoration token before gift',async t=>{
  const {add,task,calls}=setup(t),root=add('DecorationSetShopPanel');
  for(const h of ['onFreeGiftClick','onGetFreeTokenClick']){
    const b=add('claim',root,h,()=>{b.button.interactable=false});
  }
  await task('장식 세트').on();
  assert.deepEqual(calls,['onGetFreeTokenClick','onFreeGiftClick']);
});
test('advanced free counts, not ticket or hero event',async t=>{
  const {add,task,calls}=setup(t),root=add('RecruitPanel');
  const data={todayAdvancedRecruitCount:0,freeAdvancedRecruitCount:4,activeEvent:{type:'heroRecruit'}};
  root._components.push({type:'RecruitPanel',_data:data});
  add('ticket',root,'onAdvancedTicketRecruitClick',()=>assert.fail());
  add('free',root,'onAdvancedFreeRecruitClick',()=>{data.todayAdvancedRecruitCount++;data.freeAdvancedRecruitCount--;});
  await task('고급 모집').on();
  assert.equal(calls.length,2);assert.equal(data.todayAdvancedRecruitCount,2);
});
test('package handles late dot',async t=>{
  const {add,task,tick,calls}=setup(t),root=add('prefabGiftShop');
  root.GiftShopComponent={};
  const tab=add('SUPPLY_GIFT',add('toggleContainer',root));
  tab.GiftShopToggleCellComponent={};tab.toggle={node:tab,isChecked:true};
  const view=add('SUPPLY_GIFT',add('viewParentNode',root));
  const b=add('btnGetFreeReward',add('nodeTop',view),'onBtnGetFreeReward',()=>{b.button.interactable=false});
  let ticks=0;tick(()=>{if(++ticks===3)add('redPoint',tab)});
  await task('패키지 상점').on();assert.deepEqual(calls,['onBtnGetFreeReward','WORLD']);
});

for(const mode of ['delayed','disabled','mixed','duplicate','unchanged'])test('VIP touch and reward '+mode,async t=>{
  const {add,task,tick,env,scene,calls}=setup(t);
  env.TOPWAR_NAV.closeSalePanelByName=async()=>{scene.length=0;};
  const vip=add('vipNode');
  vip._components.push({type:'vipNode'});
  vip.hasEventListener=add('icon',vip).hasEventListener=e=>e==='touchend';
  let panel,step=0,clicked=0;
  vip.emit=e=>{assert.equal(e,'touchend');panel=add('VipMainPanel');};
  tick(()=>{
    if(!panel||++step!==10)return;
    const parent=add('rewardNode',panel);
    const box=add('btnReward',parent,'onRewardClick',()=>{
      clicked++;
      let remaining=4;
      if(mode==='delayed')tick(()=>{if(!--remaining)box.button.interactable=false;});
    });
    box.button.clickEvents.push({handler:mode==='mixed'?'onBuyClick':'playSound'});
    if(mode==='disabled')box.button.interactable=false;
    if(mode==='duplicate')add('btnReward',parent,'onRewardClick',()=>assert.fail());
  });
  const job=task('VIP 상자');
  await job.on();
  assert.equal(clicked,Number(['delayed','unchanged'].includes(mode)),job.state().message);
  assert.equal(job.state().count,Number(mode==='delayed'),job.state().message);
  assert.ok(!calls.includes('BASE'));
  await job.on();
  assert.ok(clicked<=1);
});

for(const mode of ['marked','unmarked','character'])test('VIP profile failure '+mode,async t=>{
  const {env,add,scene,task,calls}=setup(t);
  env.TOPWAR_NAV={closeSalePanelByName:async()=>{scene.length=0;}};
  if(mode==='character')env.TOPWAR_CHARACTER_NAV={inspectAccountBasicInfo:async()=>({account:{uid:'123',server:100}})};
  const vip=add('vipNode',add('vipNode',add('topnode1')));
  vip._components.push({type:'vipNode'},{type:'MainGuideDelegate'});
  vip.hasEventListener=h=>h==='touchend';
  let opened=false;
  vip.emit=()=>{
    opened=true;
    const parent=add('rewardNode',add('VipMainPanel'));
    if(mode==='marked')add('redPoint',parent);
    const btn=add('btnReward',parent,'onRewardClick',()=>{btn.button.interactable=false;});
  };
  const job=task('VIP 상자');
  await job.on();
  assert.ok(opened,job.state().message);
  assert.deepEqual(calls,mode==='unmarked'?[]:['onRewardClick']);
  if(mode!=='character'){
    const cart=task('장바구니');
    await cart.on();
    assert.match(cart.state().message,/계정 미확인/);
  }
});

for(const mode of ['frame','inside','stuck'])test('VIP closes reward then panel '+mode,async t=>{
  const {add,scene,task,calls,tick}=setup(t);
  const layer=add('PopLayer'),frame=add('UIFrameScreenWithBottom',layer);
  const panel=add('VIPMainPanel',add('CONTENT',frame));
  add('CLOSE',layer,'close',()=>assert.fail());
  const exit=add('CLOSE',mode==='inside'?panel:frame,'closeBtnClick',()=>{
    assert.equal(scene.length,1);
    if(mode!=='stuck')layer.children.shift();
  });
  exit.button.clickEvents.push({handler:'close'});
  const btn=add('btnReward',add('rewardNode',panel),'onRewardClick',()=>{
    btn.button.interactable=false;
    let delay=3;
    tick(()=>{
      if(--delay!==0)return;
      const pop=add('rewardOutPanel');
      add('closeNode',pop,'onMaskCloseClick',()=>{scene.pop();});
    });
  });
  const job=task('VIP 상자');
  await job.on();
  assert.deepEqual(calls,['onRewardClick','onMaskCloseClick','closeBtnClick']);
  assert.equal(job.state().failed,mode==='stuck');
  assert.equal(layer.children.includes(frame),mode==='stuck');
});
