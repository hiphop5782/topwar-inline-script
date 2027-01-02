import test from 'node:test';
import assert from 'node:assert/strict';
import { createGatherFacility } from '../src/features/gather-facility/runtime.js';

function fixture({ wild=null, preset=false, five=false, delayed=false, title='전투 정예', own=false, scroll=false, dated=false, lateShort=false,preview=false, occupied=0,stopAfterFirst=false,multiple=false, storage=new Map(), mode="", model="", shared=false, free=105, sizes=[15,15,15,15,15,15,15,15,0], frozen=false, managed=false, empty=false, lateDrop=false, noEstimate=false, estimate="01:05:00", instant=false, ambiguous = false, full = false } = {}) {
  let skipped=own==='march'?1:0;
  let api; const started = Date.now();
  let clock = started, jumped = false, panel, dispatched = 0, chat;
  const actions = [];
  const node = (name, components = [], children = []) => ({ name, _components: components,
    children, activeInHierarchy: true, getComponent(type) { return components.find(c => c.type === type); } });
  const label = text => node('label', [{ type: 'cc.Label', string: text }]);
  const button = (name, handler, text = '') => node(name,
    [{ type: 'Button', interactable: true, clickEvents: [{ handler, customEventData: '' }] }], text ? [label(text)] : []);
  const ui = { type: 'NWorldMapUIMyMarchComponent', myMarchLabel: { string: full ? '1/1' : '0/5' },
    cells: full ? [{ _marchId: 'old', getMarchInfo: () => ({ target_tx: 1, target_ty: 1 }) }] : [] };
  for(let i=0;i<occupied;i++)ui.cells.push({_marchId:'existing'+i,getMarchInfo:()=>own==='march'&&i===0?{target_tx:104,target_ty:105}:{target_tx:i+1,target_ty:2}});
  if(occupied)ui.myMarchLabel.string=occupied+'/5';
  const root = node('root', [], [node('marches', [ui])]);
  const remove = n => { n.activeInHierarchy = false; root.children = root.children.filter(c => c !== n); };
  const building = { type: 'BuildingItem', GroupId: title===null?0:7700, ProfessionTalentNewClick() {
    const academy = { type: 'ProfessionTalentMainNew',
      contentNode: { getChildByName: () => node('cell1', [{ type: 'ProfessionTalentMainItem', titleLabel: { string: title } }]) },
      close() { remove(academy.node); } };
    academy.node = node('academy', [academy]); root.children.push(academy.node);
  } };
  root.children.push(node('school', [building]));
  const chatButton = button('New Button', 'onOpenChat');
  const mainChat = { type: 'MainUIChatCompent' };
  mainChat.node = node('mainchat', [mainChat], [chatButton]); root.children.push(mainChat.node);
  function openChat() {
    const position = { type: 'AllianceRecordChatCellPosClickEvent', resultLen: ambiguous ? 2 : 1,
      _targetX: 104, _targetY: 105, posClick() { jumped = true; } };
    const cell = { type: 'AllianceRecordChatCell' };
    cell.node = node('recordCell', [cell, position], [label('오딘 채집 시설 건설 메시지')]);
    const record = { type: 'NAllianceRecordChatView' };
    record.node = node('record', [record], wild?[]:[cell.node]);
    if(multiple){
      for(const x of (five?[104,105,106,107,108]:dated?[107,106,105,104]:[104,105,106,107])){
        const c={type:'AllianceRecordChatCell',_data:dated?{sendTime:(started-1000*x)/1000}:null};
        c.node=node('recordCell',[c,{...position,_targetX:x}],[label('오딘 채집 시설 건설 메시지')]);
        c.node.getBoundingBoxToWorld=()=>({y:(108-x)*80,height:80});
        record.node.children.unshift(c.node);
      }
    }
    if(multiple)cell.node.getBoundingBoxToWorld=()=>({y:320,height:80});
    if(scroll){
      const rows=record.node.children.splice(0);
      record.node.children.push(rows[0]);
      record.node._components.push({type:'ScrollView',scrollToTop(duration){
        assert.equal(duration,0);
        record.node.children=rows;
      }});
    }
    const header = { type: 'TLChatHeadListPrefab', currChannel: 5,
      onClickSubToggle(e, channel) { assert.equal(channel, '98'); this.currChannel = Number(channel); } };
    chat = { type: 'TLChatMainPrefab', closeClick() { remove(chat.node); } };
    chat.node = node('chat', [chat, header], [record.node]); root.children.push(chat.node);
  }
  const env = {
    Date: { now: () => clock }, setTimeout(callback, ms) { clock += ms; queueMicrotask(callback); },
    cc: { Button: 'Button', js: { getClassName: c => c.type }, director: { getScene: () => root },
      Component: { EventHandler: { emitEvents(events,evt) {
        const handler = events[0].handler; actions.push(handler);
        if (handler === 'onOpenChat') openChat();
        else if(handler==='onAttackBtnClick'){
          assert.equal(events[0].customEventData,'0');
          remove(root.children.find(n=>n.name==='resource'));
          panel={type:'BattleEmPanel',fightNode:button('fight','StartFight'),getBattleParams:()=>({armyListNew:[{armyNum:10}]})};
          panel.node=node('BattlePanel',[panel,{type:'MarchBattleTipsComponent'}],[panel.fightNode]);root.children.push(panel.node);
        }
        else if(handler==='onPresetMarchBtnClick'){
          panel._PresetMarchNum=2;panel.params={armyListNew:[{armyNum:140}]};panel.tips.collectTimeLabel.string='11:00:00';
        }
        else if(handler==='onStationClick'&&mode==='defense'){
          remove(root.children.find(n=>n.name==='tower'));
          const r=node('DefensePanel',[],[label('3레벨 정제'),label('유닛 수량 '+(lateShort&&!skipped?2476:2500-free)+'/2500'),button('defend','onDefend','방어'),button('trash','kick','삭제')]);
          r.children.forEach(n=>n.parent=r);
          if(lateShort&&!skipped){
            const outer=node('DialogShell',[],[r,button('X','onCloseBtnClick')]);
            r.parent=outer;root.children.push(outer);
          }else root.children.push(r);
        }
        else if(handler==='onCloseBtnClick'){
          skipped++;remove(root.children.find(n=>n.name==='DialogShell'));
        }
        else if(handler==='onDefend'){
          remove(root.children.find(n=>n.name==='DefensePanel'));
          const tips={type:'MarchBattleTipsComponent',collectTimeLabel:{string:delayed?'00:00:00':'12:00:00'},marchTimeLabel:{string:'00:00:30'}};
          panel={type:'BattleEmPanel',fightNode:button('fight','StartFight'),getBattleParams:()=>panel.params,tips};
          const common=node('HeroArmyPanel');
          const armyParent=node('armyParent');armyParent.parent=common;
          const slots=sizes.map((size,i)=>{
            const slot=button('TroopsHeadItem','onItemClick');
            const num=label(String(size));num.name='num';slot.children.push(num);slot.index=i;
            if(shared){
              slot.parent=armyParent;slot.children.push(node('levelHero'));
              slot._components[0].clickEvents.push({handler:'onOtherEvent'});
            }
            if(['grid','nested','manual'].includes(model)){
              slot.name='pos'+i;slot.parent=armyParent;slot._components=[];
              slot.getBoundingBoxToWorld=()=>({x:100+(i%3)*100,y:100+Math.floor(i/3)*100,width:80,height:80});
              return slot;
            }
            if(model){
              slot.name='army'+i;slot._components.push({type:model,pos:i});
              slot.parent=armyParent;
            }
            return slot;
          });
          const hero=button('TroopsHeadItem','onItemClick');
          hero.parent=node(model?'myHeroNode':'heroParent');hero.parent.parent=common;
          panel.node=node('BattlePanel',[panel,tips],[delayed?button('quickArmyNode','onClick',''):button('quick','quickGather','빠른 채집'),...slots,hero,...(model?[hero,hero].map(v=>({...v})):[]),panel.fightNode]);
          if(['grid','nested','manual'].includes(model)){
            panel.armyParent=armyParent;armyParent.children=slots;
            panel.node.children=[panel.node.children[0],armyParent,hero,panel.fightNode];
            if(model!=='grid'){
              panel.armyParent=node('content',[],Array.from({length:75},()=>node('battleArmyItem')));
              slots.forEach((slot,i)=>{slot.name='pos'+(Math.floor(i/3)*10+i%3+1);});
              panel.armylayout=node('layout1',[],[node('first',[],slots.slice(0,4)),node('second',[],slots.slice(4))]);
              if(model==='manual'){
                panel.armylayout=node('layout1',[],[node('first'),node('second')]);
                const canvas={getBoundingClientRect:()=>({width:600,height:800,left:0,top:0})};
                env.document={querySelector:()=>canvas,addEventListener(k,f){env.down=f},removeEventListener(){}};
                env.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
                const original=env.setTimeout;
                env.setTimeout=(cb,ms)=>ms===180000?null:original(cb,ms);
                env.tap=i=>{
                  const x=140+(i%3)*100,y=660-Math.floor(i/3)*100;
                  env.down({isTrusted:true,target:canvas,clientX:x,clientY:y});
                  env.TOPWAR.clickCanvasRatio(x/600,y/800);
                };
              }
            }
            env.cc.view={getVisibleSize:()=>({width:600,height:800})};
            env.TOPWAR.clickCanvasRatio=(x,y)=>{
              const index=Math.round((x*600-140)/100)+3*Math.round(((1-y)*800-140)/100);
              env.cc.Component.EventHandler.emitEvents([{handler:'onItemClick'}],{target:slots[index]});
            };
          }
          if(preset){
            const n=button('normal','onPresetMarchBtnClick');n.parent=node('2');n.parent.parent=node('presetList');panel.node.children.push(n);
          }
          root.children.push(panel.node);
        }
        else if(handler==='quickGather'||(mode==='defense'&&handler==='onClick')){
          panel.params={armyListNew:sizes.map((armyNum,pos)=>({armyNum,pos:['nested','manual'].includes(model)?Math.floor(pos/3)*10+pos%3+1:pos}))};
          if(preset)panel.tips.collectTimeLabel.string='04:54:13';else if(delayed)panel.pending='12:00:00';else panel.tips.collectTimeLabel.string=sizes[0]===38?'34:12:00':'12:00:00';
        }
        else if(handler==='onItemClick'){
          const slot=evt.target;
          assert.ok(panel.params.armyListNew[slot.index]?.armyNum>0,'must be occupied troop slot');
          if(frozen)return;
          panel.params.armyListNew[slot.index].armyNum=0;slot.activeInHierarchy=false;
          const n=panel.params.armyListNew.reduce((sum,u)=>sum+u.armyNum,0);
          panel.tips.collectTimeLabel.string=String(Math.floor(n/10)).padStart(2,'0')+':'+String(n%10*6).padStart(2,'0')+':00';
        }
        else if (handler === 'onGather'||handler==='onStationClick') {
          const popup = root.children.find(n => n.name === 'tower'); remove(popup);
          const tips = { type: 'MarchBattleTipsComponent', collectTimeNode: { activeInHierarchy: false },
            collectTimeLabel: { string: noEstimate||delayed?'':estimate },marchTimeLabel:{string:'00:01:00'} };
          panel = { type: 'BattleEmPanel', fightNode: button('fight', 'StartFight'),
            tips,close(){skipped++;remove(panel.node);},params:managed&&!empty?{armyListNew:[{armyNum:2}]}:null,getBattleParams: () => panel.params };
          panel.node = node('BattlePanel', [panel, tips], [button('quickArmyNode', 'onClick'), panel.fightNode]);
          root.children.push(panel.node);
        } else if (handler === 'onClick'&&!instant) {panel.params = { armyListNew: [{ armyNum: 2 }] };if(delayed)panel.pending=estimate;}
        else if (handler === 'StartFight'||(instant&&handler==='onClick')) {
          dispatched++;
          ui.cells.push({ _marchId: (managed||multiple)?'odin'+dispatched:'odin', getMarchInfo: () => ({ target_tx: (managed||multiple)?103+skipped+dispatched:104, target_ty: 105 }) });
          ui.myMarchLabel.string = (occupied+dispatched)+'/5'; remove(panel.node);
        } else throw Error('Unexpected action: ' + handler);
      } } } },
    TOPWAR_NAV: { goto: async state => { actions.push(state); return { ok: true }; } },
    TOPWAR: {
      range: () => ({ k: 123 }),
      objects: () => wild?[{time:new Date(clock).toISOString(),c:901,serverId:123,x:104,y:105,pointType:4,
        r:{itemId:wild==='oil'?506:1603,ownerId:wild==='taken'?77:0,amount:1000,expireTime:Math.floor(started/1000)+9000}}]:[],
      moveMapToStableUnified: async (x, y) => {
        if(!managed&&!wild)assert.equal(jumped, true);
        assert.equal(x, 104+skipped+((managed||multiple)?dispatched:0)); assert.equal(y, 105);
        return { ok: true, source: 'network901' };
      },
      clickCanvasCenter() {
        if(wild){
          const p={type:'NWorldResourcePopup',_tileInfo:{serverId:123,tileX:104,tileY:105,extData:{ownerId:wild==='late'?99:0}},
            _resInfo:{type:20,amount:1000},nobodyPopNode:node('free'),close(){remove(p.node)}};
          const gather=button('gather','onAttackBtnClick'),build=button('build','onAttackBtnClick');
          gather._components[0].clickEvents[0].customEventData='0';
          build._components[0].clickEvents[0].customEventData='1';
          p.node=node('resource',[p],[p.nobodyPopNode,build,gather]);root.children.push(p.node);return;
        }
        const popup = { type: 'TowerPopup',_cfg:{produce_type:20},timeLeftLabel:{string:(lateShort||preview==='short')&&!skipped?'08:40:00':mode==='defense'?'10:00:30':'01:00:00'}, ownerDialogFrame: {},
          _tileInfo: { type: 24, tileX: 104+skipped+((managed||multiple)?dispatched:0), tileY: 105, serverId: 123 } };
        const btn=button('gather', 'onGather', mode==='late'?'채집하기':'채집');
        if(mode==='late'){
          btn.activeInHierarchy=false;
          btn._components[0].clickEvents.unshift({handler:'playSound'});
          queueMicrotask(()=>{btn.activeInHierarchy=true;});
        }
        if(mode==='attack'){
          btn._components[0].clickEvents=[{handler:'onAttackBtnClick',customEventData:'1'}];
        }
        popup.node=node('tower',[popup],mode==='duplicate'?[btn,button('other','onGather','채집')]:[btn]);
        if(mode==='station'||mode==='disabled'||mode==='defense'){
          const station=button('station','onStationClick','주둔 채집');
          station._components[0].interactable=mode!=='disabled';
          popup.node.children.push(station);
        }
        if(own==='return'&&!skipped){
          popup.node.children=[button('btnReturn','onReturnBtnClick','부대 철수')];
          popup.close=()=>{actions.push('skipOwn');skipped++;remove(popup.node);};
        }
        if(preview){
          const full=!skipped||preview==='all';
          popup.node.children.push(label('남은 시간: 06:08:42'));
          if(preview==='split')popup.node.children.push(label('부대 용량:'),label(full?'2,500/2,500':'2395/2500'));
          else popup.node.children.push(label('부대 용량: '+(full?(preview==='short'?'2476/2500':'2500/2500'):'2395/2500')));
          popup.close=()=>{actions.push('closeFull');skipped++;remove(popup.node);};
        }
        root.children.push(popup.node);
      }
    }
  };
  if(managed)env.TOPWAR_FACILITY_901={recent:()=>[0,1,2,3].map(i=>({serverId:123,x:104+i,y:105,type:20,createTime:scroll?started-5000+i*1000:undefined})),note(){}};
  api = createGatherFacility(env);
  { const timer = env.setTimeout; env.setTimeout = (cb, ms) => timer(() => { if(panel?.pending&&ms===150){panel.tips.collectTimeLabel.string=panel.pending;panel.pending=null;}if(lateDrop&&panel?.params&&ms===350&&panel.tips)panel.tips.collectTimeLabel.string="00:05:00";if(stopAfterFirst&&dispatched===1&&ms===650)api.stop();if (clock - started > 90000) api.stop(ambiguous||full?'사용자 중지':api.state().message); cb(); }, ms); }
  return { api, actions, tap:i=>env.tap(i), dispatched: () => dispatched };
}

test('CE checks again after dispatch but never reuses the same Odin facility', async () => {
  const f = fixture(); await f.api.start();
  const s = f.api.state();
  assert.equal(s.results.length, 1, s.message);
  assert.equal(s.profession.role, 'CE');
  assert.equal(s.results[0].action, 'GATHER');
  assert.equal(s.results[0].troopMode, 'GAME_QUICK_FORMATION');
  assert.equal(f.dispatched(), 1);
  assert.deepEqual(f.actions, ['BASE', 'WORLD', 'onOpenChat', 'onGather', 'onClick', 'StartFight','WORLD','onOpenChat']);
});

test('ambiguous system-message coordinates cannot trigger a dispatch', async () => {
  const f = fixture({ ambiguous: true }); await f.api.start();
  assert.equal(f.dispatched(), 0);
  assert.equal(f.api.state().running, false);
  assert.equal(f.actions.includes('StartFight'),false);
});

test('CE does not open chat or recall a march when the queue is full', async () => {
  const f = fixture({ full: true }); await f.api.start();
  assert.equal(f.dispatched(), 0);
  assert.equal(f.actions.includes('onOpenChat'), false);
  assert.match(f.api.state().message, /빈 대열 없음/);
});

test('integrated gathering fills all five slots with verified Odin marches only',async()=>{
  const f=fixture({five:true,multiple:true,managed:true});
  await f.api.fillOdin(new AbortController().signal,()=>{});
  assert.equal(f.dispatched(),5);
  assert.equal(f.actions.includes('onClick'),false);
  assert.deepEqual(f.api.state().results.map(r=>r.x),[104,105,106,107,108]);
});

for(const instant of [false,true])test('empty Odin formation: quick button '+(instant?'dispatches immediately':'fills troops before StartFight'),async()=>{
  const f=fixture({managed:true,empty:true,instant});
  await f.api.fillOdin(new AbortController().signal,()=>{});
  assert.equal(f.dispatched(),4);
  assert.equal(f.actions.filter(a=>a==='onClick').length,4);
  assert.equal(f.actions.filter(a=>a==='StartFight').length,instant?0:4);
  assert.equal(f.api.state().results.length,4);
});

test('Odin skips a formation without a collection estimate',async()=>{
  const f=fixture({managed:true,noEstimate:true});
  const status=await f.api.fillOdin(new AbortController().signal,()=>{});
  assert.match(status,/채집 시간 미확인/);
  assert.equal(f.dispatched(),0);
  assert.ok(!f.actions.includes('onClick'));
});

test('standalone CE waits for late action row and sends only the gather handler',async()=>{
  const f=fixture({mode:'late'});await f.api.start();
  assert.equal(f.dispatched(),1);
  assert.ok(!f.actions.includes('playSound'));
});
for(const mode of ['duplicate','attack'])test('standalone CE stops safely and reports '+mode,async()=>{
  const f=fixture({mode});await f.api.start();
  assert.equal(f.dispatched(),0);
  assert.match(f.api.state().message,mode==='duplicate'?/후보 2개/:/onAttackBtnClick/);
  assert.equal(f.actions.filter(x=>x==='onOpenChat').length,1);
});

for(const managed of [false,true])test('prefer 주둔 채집 over ordinary gather, managed='+managed,async()=>{
  const f=fixture({managed,mode:'station'});
  if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});
  else await f.api.start();
  assert.equal(f.actions.includes('onGather'),false);
  assert.equal(f.actions.filter(x=>x==='onStationClick').length,managed?4:1);
  assert.equal(f.dispatched(),managed?4:1);
});
test('disabled stationing never redirects to ordinary gathering',async()=>{
  const f=fixture({mode:'disabled'});await f.api.start();
  assert.equal(f.dispatched(),0);
  assert.match(f.api.state().message,/주둔 채집 후보 0/);
});

for(const managed of [true,false])test('station defense with 2395/2500 places trims quick formation and never kicks a player '+managed,async()=>{
  const f=fixture({managed,mode:'defense'});
  if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
  assert.equal(f.dispatched(),managed?4:1,f.api.state().message);
  assert.ok(f.api.state().results.every(r=>r.troops>=100&&r.troops<=105));
  assert.equal(f.actions.includes('kick'),false);
  assert.equal(f.actions.filter(a=>a==='onDefend').length,f.dispatched());
  assert.equal(f.actions.filter(a=>a==='quickGather').length,f.dispatched());
});
test('skip a 10 hour station with fewer than 100 slots',async()=>{
  const f=fixture({mode:'defense',free:80});await f.api.start();
  assert.equal(f.dispatched(),0);assert.ok(!f.actions.includes('onDefend'));
  assert.match(f.api.state().message,/80명/);
});

test('reduce excessive duration even when the tower has ample space',async()=>{
  const f=fixture({mode:'defense',free:500});await f.api.start();
  assert.equal(f.dispatched(),1);assert.ok(f.actions.includes('onItemClick'));
  assert.ok(f.api.state().results[0].collect<=37800);
});

test('342 troops in nine equal slots keeps three slots for ten hours',async()=>{
  const f=fixture({mode:'defense',free:500,sizes:Array(9).fill(38)});await f.api.start();
  assert.equal(f.actions.filter(a=>a==='onItemClick').length,6);
  assert.equal(f.api.state().results[0].troops,114);
});
test('unconfirmed slot removal does not repeat or dispatch',async()=>{
  const f=fixture({mode:'defense',frozen:true});await f.api.start();
  assert.equal(f.actions.filter(a=>a==='onItemClick').length,1);
  assert.equal(f.dispatched(),0);
});

test('342 troops in shared hero/army panel use only army item events',async()=>{
  const f=fixture({mode:'defense',shared:true,free:500,sizes:Array(9).fill(38)});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.actions.filter(a=>a==='onItemClick').length,6);
  assert.equal(f.api.state().results[0].troops,114);
  assert.ok(!f.actions.includes('onOtherEvent'));
});

for(const model of ['NBattleArmy','BattleArmyItem'])test('three hero buttons do not hide the nine '+model+' units',async()=>{
  const f=fixture({mode:'defense',model,free:500,sizes:Array(9).fill(38)});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.api.state().results[0].troops,114);
});

test('nine placed grid cells without button events are selected by their own bounds',async()=>{
  const f=fixture({mode:'defense',model:'grid',free:500,sizes:Array(9).fill(38)});
  await f.api.start();assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.api.state().results[0].troops,114);
});

test('nested 4+5 grid positions ignore the 75-entry selection list',async()=>{
  const f=fixture({mode:'defense',model:'nested',free:500,sizes:Array(9).fill(38)});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);assert.equal(f.api.state().results[0].troops,114);
});
for(const managed of [false,true])test('unmapped slots with 1433 free places keep sufficient formation '+managed,async()=>{
  const f=fixture({mode:'defense',model:'manual',free:1433,sizes:Array(9).fill(38),managed});
  if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
  assert.ok(f.dispatched()>0,f.api.state().message);
  assert.equal(f.actions.filter(a=>a==='StartFight').length,f.dispatched());
  assert.ok(f.api.state().results.every(r=>r.troops===342&&r.collect>r.left));
  assert.ok(!f.actions.includes('onItemClick'));
});
test('unmapped slots still block a late time drop',async()=>{
  const f=fixture({mode:'defense',model:'manual',free:1433,sizes:Array(9).fill(38),lateDrop:true});
  await f.api.start();
  assert.equal(f.dispatched(),0);assert.ok(!f.actions.includes('StartFight'));
});
test('290 target is an optimization, not a required tap when 348 fit',async()=>{
  const f=fixture({mode:'defense',model:'manual',free:1433,sizes:Array(6).fill(58)});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.api.state().results[0].troops,348);
  assert.equal(f.actions.filter(a=>a==='StartFight').length,1);
  assert.ok(!f.actions.includes('onItemClick'));
});
test('over capacity: learn six verified manual removals, reuse on next run without clicking remaining three',async()=>{
  const options={mode:'defense',model:'manual',free:120,sizes:Array(9).fill(38),storage:new Map()};
  const f=fixture(options);await f.api.start();
  assert.equal(f.dispatched(),0);
  for(let i=0;i<6;i++){f.tap(i);await Promise.resolve();}
  assert.match(f.api.state().message,/6\/9/);
  assert.match(f.api.state().slotReport,/남은 병력 114명/);
  const next=fixture(options);await next.api.start();
  assert.equal(next.dispatched(),1,next.api.state().slotReport);
  assert.equal(next.api.state().results[0].troops,114);
});

test('no learning prompt when the smallest feasible formation exceeds capacity',async()=>{
  const f=fixture({mode:'defense',model:'manual',free:105,sizes:Array(9).fill(38)});
  await f.api.start();
  assert.match(f.api.state().message,/시설 여유 105명 · 슬롯 단위 최소 114명/);
  assert.equal(f.dispatched(),0);
});

test('standalone defense continues after first deployment until all four available facilities are used',async()=>{
  const f=fixture({mode:'defense',multiple:true,free:500,sizes:Array(9).fill(38)});
  await f.api.start();
  assert.equal(f.dispatched(),4,f.api.state().message);
  assert.deepEqual(f.api.state().results.map(v=>v.x),[104,105,106,107]);
  assert.equal(f.actions.filter(a=>a==='onDefend').length,4);
  assert.match(f.api.state().message,/4\/5대열/);
});
test('standalone only takes the two remaining slots',async()=>{
  const f=fixture({mode:'defense',multiple:true,occupied:3});
  await f.api.start();assert.equal(f.dispatched(),2);assert.match(f.api.state().message,/2\/2대열/);
});
test('stop between facilities prevents second dispatch',async()=>{
  const f=fixture({mode:'defense',multiple:true,stopAfterFirst:true});
  await f.api.start();assert.equal(f.dispatched(),1);assert.equal(f.actions.filter(a=>a==='onOpenChat').length,1);
  assert.match(f.api.state().message,/사용자 중지/);
});

for(const managed of [false,true])test('skip full preview before station click and deploy at next Odin, managed='+managed,async()=>{
  const f=fixture({mode:'defense',managed,preview:managed?'split':'inline',multiple:true,occupied:3});
  if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
  assert.deepEqual(f.api.state().results.map(v=>v.x),[105,106]);
  assert.equal(f.actions.filter(a=>a==='onStationClick').length,2);
  assert.ok(f.actions.indexOf('closeFull')<f.actions.indexOf('onStationClick'));
  assert.match(f.api.state().message,/만석 1곳/);
});
test('no station or defense click when all previews are full',async()=>{
  const f=fixture({mode:'defense',multiple:true,preview:'all'});
  await f.api.start();
  assert.equal(f.dispatched(),0);
  assert.equal(f.actions.filter(a=>a==='closeFull').length,4);
  assert.ok(!f.actions.includes('onStationClick')&&!f.actions.includes('onDefend'));
  assert.match(f.api.state().message,/만석 4곳/);
});

for(const managed of [false,true])for(const lateShort of [true,false])test('24 free, minimum 87: skip and continue, late='+lateShort+' managed='+managed,async()=>{
  const f=fixture({mode:'defense',multiple:true,occupied:3,preview:lateShort?false:'short',lateShort,managed});
  if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
  assert.deepEqual(f.api.state().results.map(r=>r.x),[105,106],f.api.state().message);
  assert.equal(f.actions.filter(a=>a==='onDefend').length,2);
  assert.equal(f.actions.filter(a=>a==='onStationClick').length,lateShort?3:2);
  assert.equal(f.actions.filter(a=>a===(lateShort?'onCloseBtnClick':'closeFull')).length,1);
  assert.match(f.api.state().message,/정원 부족 1곳 제외/);
});

for(const managed of [false,true])for(const own of ['return','march'])test('skip my existing Odin gathering '+own+' managed='+managed,async()=>{
 const f=fixture({mode:'defense',multiple:true,occupied:3,managed,own});
 if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
 assert.deepEqual(f.api.state().results.map(r=>r.x),[105,106],f.api.state().message);
 assert.equal(f.actions.includes('onReturnBtnClick'),false);
 assert.equal(f.actions.filter(x=>x==='skipOwn').length,own==='return'?1:0);
});
test('newest dated Odin messages win over reversed hierarchy and undated 901',async()=>{
 const f=fixture({mode:'defense',multiple:true,occupied:3,managed:true,dated:true});
 await f.api.fillOdin(new AbortController().signal,()=>{});
 assert.deepEqual(f.api.state().results.map(r=>r.x),[104,105]);
});

test('scroll to top and prefer highest visual row over newer 901 entries',async()=>{
 const f=fixture({mode:'defense',multiple:true,occupied:3,managed:true,scroll:true});
 await f.api.fillOdin(new AbortController().signal,()=>{});
 assert.deepEqual(f.api.state().results.map(r=>r.x),[104,105]);
});

test('manual input cancels a pending gathering retry without waiting for timeout',async()=>{
  let armed,cleared=false;
  const pending=new Promise(resolve=>{armed=resolve});
  const api=createGatherFacility({
    setTimeout(){armed();return 41;},
    clearTimeout(id){cleared=id===41;}
  });
  const done=api.start();
  await pending;
  api.stop('manual');
  await done;
  assert.equal(cleared,true);
  assert.equal(api.state().running,false);
  assert.equal(api.state().message,'manual');
});

test('survey CE once per session and use the last free march once',async()=>{
  const f=fixture({occupied:4,managed:true});
  const session=new AbortController();
  const role=await f.api.beginSession(session.signal,()=>{});
  assert.equal(role.role,'CE');
  for(let i=0;i<2;i++){
    const status=await f.api.runManaged(new AbortController().signal,()=>{},role);
    assert.match(status,i===0?/1\/1대열/:/빈 대열 없음/);
  }
  assert.equal(f.actions.filter(a=>a==='BASE').length,1);
  assert.equal(f.dispatched(),1);
  session.abort();
  await f.api.beginSession(new AbortController().signal,()=>{});
  assert.equal(f.actions.filter(a=>a==='BASE').length,2);
});

for(const title of ['직업 선택','',null])test('unknown profession uses CE without retrying academy: '+title,async()=>{
  const f=fixture({title,occupied:4,managed:true,mode:'defense'});
  const session=new AbortController();
  const role=await f.api.beginSession(session.signal,()=>{});
  assert.equal(role.role,'UNKNOWN');
  for(let i=0;i<2;i++){
    const status=await f.api.runManaged(new AbortController().signal,()=>{},role);
    assert.match(status,/직업 미확인/);
  }
  assert.equal(f.dispatched(),1);
  assert.equal(f.actions.filter(a=>a==='BASE').length,1);
});
test('abort during profession check never starts gathering',async()=>{
  const f=fixture({title:'',managed:true});
  const controller=new AbortController();
  const pending=f.api.beginSession(controller.signal,()=>{});
  controller.abort();
  await assert.rejects(pending);
  assert.equal(f.dispatched(),0);
  assert.equal(f.api.state().running,false);
});

test('reject short estimates before quick deployment and ordinary StartFight',async()=>{
  for(const managed of [true,false]){
    const f=fixture({managed,instant:true,estimate:'00:59:30'});
    if(managed)await f.api.fillOdin(new AbortController().signal,()=>{});else await f.api.start();
    assert.equal(f.dispatched(),0);assert.ok(!f.actions.includes('onClick'));
  }
});
test('slot trimming picks the larger formation when the nearest one falls short',async()=>{
  const f=fixture({mode:'defense',free:500,sizes:[20,20,20,20,20,20,0,0,0]});
  await f.api.start();
  const result=f.api.state().results[0];
  assert.ok(result,f.api.state().message);
  assert.ok(result.collect>result.left);assert.equal(result.troops,120);
});

test('station cancels if the final estimate falls below facility time',async()=>{
  const f=fixture({mode:'defense',free:500,lateDrop:true});
  await f.api.start();
  assert.equal(f.dispatched(),0);assert.ok(!f.actions.includes('StartFight'));
  assert.match(f.api.state().message,/출정 보류/);
});

for(const mode of ['defense','station'])test('empty '+mode+' selects quickArmyNode once before delayed estimate',async()=>{
  const f=fixture({mode,delayed:true});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.actions.filter(a=>a==='onClick').length,1);
  assert.ok(f.actions.indexOf('StartFight')>f.actions.indexOf('onClick'));
  const result=f.api.state().results[0];
  assert.ok(result.collect>result.left);
});
for(const estimate of ['00:30:00',''])test('after selecting troops, block short or missing time '+estimate,async()=>{
  const f=fixture({mode:'station',delayed:true,estimate});
  await f.api.start();
  assert.equal(f.actions.filter(a=>a==='onClick').length,1);
  assert.equal(f.dispatched(),0);
  assert.ok(!f.actions.includes('StartFight'));
});

test('standalone gathering uses last regular slot and stops at capacity',async()=>{
  const f=fixture({mode:'defense',occupied:4,multiple:true});
  await f.api.start();
  assert.equal(f.dispatched(),1);
  assert.equal(f.actions.filter(a=>a==='StartFight').length,1);
});

for(const wild of ['empty','late','taken','oil'])test('empty facility list: '+wild,async()=>{
  const f=fixture({wild,occupied:4});
  await f.api.start();
  assert.equal(f.dispatched(),wild==='empty'?1:0,f.api.state().message);
  assert.equal(f.actions.includes('onAttackBtnClick'),wild==='empty');
  if(wild==='empty')assert.equal(f.api.state().results[0].wild,true);
});
test('142 free slots: replace insufficient quick formation with longer preset',async()=>{
  const f=fixture({mode:'defense',preset:true,free:142,occupied:4});
  await f.api.start();
  assert.equal(f.dispatched(),1,f.api.state().message);
  assert.equal(f.api.state().results[0].troops,140);
});

test('manual gathering bypasses profession selection',async()=>{
  const f=fixture({title:'기계 전문가',mode:'defense',occupied:4});
  await f.api.start('gather');
  assert.equal(f.api.state().profession,null);
  assert.equal(f.dispatched(),1,f.api.state().message);
});
