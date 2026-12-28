import test from 'node:test';
import assert from 'node:assert/strict';
import { createTitanMapAutomation, inspectTitanScene, installTitanMapAutomation } from '../src/features/titan-map/runtime.js';

function setup() {
  let claims = 0, jumps = 0, clicks = 0;
  const env = { setInterval: () => 1, clearInterval() {}, TOPWAR: { clickCanvasCenter() { clicks++; } } };
  const scene = { components: [], popups: [] };
  const api = createTitanMapAutomation(env, () => scene);
  const panel = { _tileInfo: { tileX: 1, tileY: 2, extData: { uuid: 'a', receive_max: 20, receive_cnt: 1 } },
    _activityCfg: { extra: { left: 50, rec_other_record: {} } },
    btnReward: { activeInHierarchy: true }, labEndTime: { string: '05:00:00' },
    onGetRewardClick() { claims++; }, close() { scene.components = []; } };
  const tip = { mainNode: { activeInHierarchy: true }, _data: { x: 1, y: 2, endTime: 123 }, onJumpToClick() { jumps++; } };
  return { env, scene, api, panel, tip, claims: () => claims, jumps: () => jumps, clicks: () => clicks,
    showPanel() { scene.components = [{ type: 'WorldTiTanBlessingTreasurePop', c: panel }]; } };
}

test('OFF prevents actions; ON sends once and counts only confirmed receipt', () => {
  const f = setup(); f.showPanel(); f.api.tick(); assert.equal(f.claims(), 0);
  f.api.on(); f.api.tick(); f.api.tick(); assert.equal(f.claims(), 1); assert.equal(f.api.state().count, 0);
  f.panel._activityCfg.extra.rec_other_record.a = true;
  f.api.tick(); assert.equal(f.api.state().count, 1);
  f.api.tick(); assert.equal(f.claims(), 1);
});
test('OFF during movement cancels all remaining actions', () => {
  const f = setup(); f.scene.components = [{ type: 'TitanBlessingMainUITipsNode', c: f.tip }];
  f.api.on(); f.api.tick(); assert.equal(f.jumps(), 1);
  f.api.off(); f.showPanel(); f.api.tick(); assert.equal(f.claims(), 0); assert.equal(f.clicks(), 0);
});
test('a mismatched target never receives a claim', () => {
  const f = setup(); f.scene.components = [{ type: 'TitanBlessingMainUITipsNode', c: f.tip }];
  f.api.on(); f.api.tick(); f.panel._tileInfo.tileX = 999; f.showPanel(); f.api.tick();
  assert.equal(f.claims(), 0); assert.equal(f.api.state().enabled, false);
});
test('own, received, exhausted and quota-limited gifts are not claimed', () => {
  for (const alter of [p => p.selfTip = { activeInHierarchy: true },
    p => p._activityCfg.extra.rec_other_record.a = true,
    p => p._tileInfo.extData.receive_cnt = 20, p => p._activityCfg.extra.left = 0]) {
    const f = setup(); alter(f.panel); f.showPanel(); f.api.on(); f.api.tick(); assert.equal(f.claims(), 0);
  }
});
test('other automation and unrelated dialogs block interaction', () => {
  const f = setup(); f.showPanel(); f.env.TOPWAR_RECOVERY = { hasActiveAutomation: () => true };
  f.api.on(); f.api.tick(); assert.equal(f.claims(), 0);
  f.env.TOPWAR_RECOVERY = null; f.scene.popups = [{}, {}]; f.api.tick(); assert.equal(f.claims(), 0);
});
test('closing a popup alone is not proof of receipt and re-enabling does not resend', () => {
  const f = setup(); f.showPanel(); f.api.on(); f.api.tick(); f.scene.components = []; f.api.tick();
  assert.equal(f.api.state().count, 0);
  f.api.off(); f.api.on(); f.showPanel(); f.api.tick(); assert.equal(f.claims(), 1);
});

function addIcon(f) {
  let searches = 0, time = 100000;
  f.env.Date = { now: () => time };
  const icon = { _activityId: 81200453, icon: { node: { activeInHierarchy: true } },
    _data: { showUIType: 'ActivityTitanBlessing', icon: 'image/world_common/actUI/icon_TitanBlessingBtn' },
    onBtnClick() { searches++; } };
  f.scene.components = [{ type: 'NWorldUIActBtn', c: icon }];
  return { icon, searches: () => searches, advance: ms => time += ms };
}

test('persistent icon works with no temporary tip, waits for map, claims and verifies receipt', () => {
  const f = setup(), i = addIcon(f);
  f.api.on(); f.api.tick(); assert.equal(i.searches(), 1);
  i.advance(3000); f.api.tick(); assert.equal(f.clicks(), 0);
  let selected=0; f.scene.components.push({ type: 'NTitanBlessing', c: {mainNode:{activeInHierarchy:true},onClick(){selected++;}} });
  f.api.tick(); i.advance(800);f.api.tick();assert.equal(selected,1);assert.equal(f.clicks(),0);
  f.panel._activityCfg.id = 81200453; f.showPanel(); f.api.tick(); assert.equal(f.claims(), 1);
  f.panel._activityCfg.extra.rec_other_record.a = true; f.api.tick(); assert.equal(f.api.state().count, 1);
});

test('other activity icons and hidden Titan icons never trigger a search', () => {
  for (const change of [c => c._data.showUIType = 'OtherActivity',
    c => c._data.icon = 'another-icon', c => c.icon.node.activeInHierarchy = false]) {
    const f = setup(), i = addIcon(f); change(i.icon);
    f.api.on(); f.api.tick(); assert.equal(i.searches(), 0);
  }
});

test('icon search stops on OFF and rejects a different activity popup', () => {
  const f = setup(), i = addIcon(f); f.api.on(); f.api.tick(); f.api.off();
  i.advance(5000); f.api.tick(); assert.equal(f.clicks(), 0);
  f.api.on(); f.api.tick(); f.panel._activityCfg.id = 123; f.showPanel(); f.api.tick();
  assert.equal(f.claims(), 0); assert.equal(f.api.state().enabled, false);
});

test('scene inspection includes the verified common activity icon component', () => {
  const f = setup(), i = addIcon(f);
  const node = { activeInHierarchy: true, name: 'actBtnItem', _components: [i.icon], children: [] };
  const result = inspectTitanScene({ cc: { director: { getScene: () => node }, js: { getClassName: () => 'NWorldUIActBtn' } } });
  assert.equal(result.components[0].c, i.icon);
});

test('missing find-box response keeps ON and retries after cooldown', () => {
  const f = setup(), i = addIcon(f); f.api.on(); f.api.tick(); i.advance(16000); f.api.tick();
  assert.equal(i.searches(), 1); assert.equal(f.clicks(), 0); assert.equal(f.api.state().enabled, true);
  i.advance(29999); f.api.tick(); assert.equal(i.searches(),1);
  i.advance(1); f.api.tick(); assert.equal(i.searches(),2);
  f.api.off(); i.advance(60000); f.api.tick(); assert.equal(i.searches(),2);
});

test('next icon search proceeds before the previous receipt is confirmed', () => {
  const f = setup(), i = addIcon(f); f.api.on();
  f.panel._activityCfg.id = 81200453; f.showPanel(); f.api.tick();
  assert.equal(f.claims(), 1); assert.equal(f.api.state().waiting, 1);
  f.scene.components = [{ type: 'NWorldUIActBtn', c: i.icon }];
  f.api.tick(); assert.equal(i.searches(), 2); assert.equal(f.api.state().count, 0);
  f.panel._activityCfg.extra.rec_other_record.a = true;
  f.api.tick(); assert.equal(f.api.state().count, 1);
});

test('ON enters the world from another scene before searching', async () => {
  const f = setup(), i = addIcon(f); let moves = 0;
  f.scene.sceneName = 'Home';
  f.env.TOPWAR_NAV = { async goto(target) { assert.equal(target, 'WORLD'); moves++; f.scene.sceneName = 'NWorldMap'; return { ok: true }; } };
  f.api.on(); assert.equal(i.searches(), 0);
  await new Promise(resolve => setImmediate(resolve));
  f.api.tick(); assert.equal(moves, 1); assert.equal(i.searches(), 1);
});

test('OFF cancels queued world navigation and late completion cannot start clicking', async () => {
  const f = setup(), i = addIcon(f); let moves = 0;
  f.scene.sceneName = 'Home';
  f.env.TOPWAR_NAV = { async goto() { moves++; return { ok: true }; } };
  f.api.on(); f.api.off(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(moves, 0); assert.equal(i.searches(), 0);
});

test('unconfirmed receipt is reported without stopping the fast loop', () => {
  const f = setup(), i = addIcon(f); f.panel._activityCfg.id = 81200453;
  f.showPanel(); f.api.on(); f.scene.components = []; i.advance(16000); f.api.tick();
  assert.equal(f.api.state().enabled, true); assert.equal(f.api.state().unconfirmed, 1);
  assert.equal(f.api.state().count, 0);
});

test('ON always requests WORLD even when scene name is NWorldMap', async () => {
  const f = setup(), i = addIcon(f); let moves = 0, state = 'WORLD_MINIMAP';
  f.scene.sceneName = 'NWorldMap';
  f.env.TOPWAR_NAV = { detect: () => ({ state }), async goto(target) {
    assert.equal(target, 'WORLD'); moves++; state = 'WORLD'; return { ok: true };
  } };
  f.api.on(); assert.equal(i.searches(), 0);
  await new Promise(resolve => setImmediate(resolve)); f.api.tick();
  assert.equal(moves, 1); assert.equal(i.searches(), 1);
});

test('navigation success without a real WORLD state does not start searching', async () => {
  const f = setup(), i = addIcon(f); f.scene.sceneName = 'NWorldMap';
  f.env.TOPWAR_NAV = { detect: () => ({ state: 'BASE' }), async goto() { return { ok: true }; } };
  f.api.on(); await new Promise(resolve => setImmediate(resolve)); f.api.tick();
  assert.equal(f.api.state().enabled, false); assert.equal(i.searches(), 0);
});

test('installed automation stops on trusted input, ignores synthetic input and preserves toggle click', () => {
  const listeners = new Map();
  const env = { setInterval: () => 1, clearInterval() {},
    document: { addEventListener: (name, fn) => listeners.set(name, fn) },
    cc: { director: { getScene: () => ({ name: 'NWorldMap', children: [] }) } },
    TOPWAR_NAV: { goto: async () => ({ ok: true }) } };
  const api = installTitanMapAutomation(env);
  assert.equal(installTitanMapAutomation(env), api); assert.equal(listeners.size, 3);
  for (const type of ['pointerdown', 'wheel', 'keydown']) {
    api.on();
    listeners.get(type)({ type, key: 'Escape', isTrusted: false });
    assert.equal(api.state().enabled, true);
    listeners.get(type)({ type, key: 'Escape', isTrusted: true });
    assert.equal(api.state().enabled, false);
    assert.equal(api.state().message, '사용자 조작으로 OFF');
  }
  api.on();
  listeners.get('pointerdown')({ type: 'pointerdown', isTrusted: true,
    target: { closest: selector => selector === '[data-titan-map-toggle]' } });
  assert.equal(api.state().enabled, true);
  api.off(); assert.equal(api.state().enabled, false);
  for (const control of ['#tw26-header', '#tw26-slide-toggle', '#tw-all-edge-handle']) {
    api.on();
    const target = { closest: selector => selector.split(', ').includes(control) };
    listeners.get('pointerdown')({ type: 'pointerdown', isTrusted: true, target });
    listeners.get('keydown')({ type: 'keydown', key: 'Enter', isTrusted: true, target });
    assert.equal(api.state().enabled, true, `${control} must not stop collection`);
    listeners.get('pointerdown')({ type: 'pointerdown', isTrusted: true });
    assert.equal(api.state().enabled, false, 'game input must still stop collection');
  }
});
test('sequential mode closes exhausted map before handing over',()=>{
  const f=setup();f.panel._activityCfg.extra.left=0;f.showPanel();
  f.api.on({sequential:true});
  assert.equal(f.claims(),0);
  assert.equal(f.scene.components.length,0);
  assert.equal(f.api.state().idle,false);
  f.api.tick();assert.ok(f.api.state().idle);
});
test('sequential mode waits for the map receipt and a closed panel',()=>{
  const f=setup();let clock=0;f.env.Date={now:()=>clock};f.showPanel();f.api.on({sequential:true});
  assert.equal(f.claims(),1);assert.equal(f.api.state().waiting,1);
  f.panel._activityCfg.extra.rec_other_record.a=true;
  f.api.tick();assert.equal(f.api.state().idle,false);f.api.tick();
  assert.equal(f.api.state().count,1);assert.equal(f.api.state().idle,false);
  clock+=700;f.api.tick();
  f.panel._tileInfo.extData.uuid='b'; f.showPanel();f.api.tick();
  assert.equal(f.claims(),2);assert.equal(f.api.state().idle,false);
  f.panel._activityCfg.extra.rec_other_record.b=true;f.api.tick();
  clock+=700;f.api.tick();clock+=2000;f.api.tick();
  assert.equal(f.api.state().count,2);assert.ok(f.api.state().idle);
});
import {createTitanMapSettings} from '../src/features/titan-map/settings.js';
test('integrated map waiting is not shown as OFF', t=>{
  const elements=new Map();
  const root={querySelector(name){if(!elements.has(name))elements.set(name,{setAttribute(){},addEventListener(){}});return elements.get(name)}};
  const env={document:{createElement:()=>root},TOPWAR_TITAN_MAP_AUTO:{state:()=>({enabled:false,count:0})},
    TOPWAR_AUTO_SERVICE:{state:()=>({enabled:true,selected:['지도먹기','상자먹기'],active:'상자먹기'})}};
  for(const [k,v] of Object.entries(env)){
    const saved=globalThis[k];globalThis[k]=v;t.after(()=>{globalThis[k]=saved;});
  }
  createTitanMapSettings();
  assert.equal(root.querySelector('[data-toggle]').textContent,'통합 대기');
  assert.match(root.querySelector('[data-status]').textContent,/상자먹기 진행 중/);
});
test('inspecting tabs and scrolling the panel keeps map active, touching game stops it',()=>{
  const listeners=new Map();
  const env={setInterval:()=>1,clearInterval(){},document:{addEventListener:(k,fn)=>listeners.set(k,fn)},
    TOPWAR_NAV:{goto:async()=>({ok:true})}};
  const api=installTitanMapAutomation(env);api.on();
  for(const [type,selector] of [['pointerdown','#tw-all-tabs'],['wheel','.tw-all-page']]){
    listeners.get(type)({type,isTrusted:true,target:{closest:s=>s===selector}});
    assert.ok(api.state().enabled);
  }
  listeners.get('pointerdown')({type:'pointerdown',isTrusted:true,target:{closest:()=>false}});
  assert.equal(api.state().enabled,false);
});
test('expired map closes only its window and remains enabled',()=>{
  const f=setup();f.panel.labEndTime.string='00:00:00';f.showPanel();f.api.on();
  assert.equal(f.api.state().enabled,true);
  assert.equal(f.scene.components.length,0);assert.equal(f.claims(),0);
});

test('map tips only activate the matching treasure handler, never a march or canvas',()=>{
  const f=setup();let now=0;f.env.Date={now:()=>now};
  f.scene.components=[{type:'TitanBlessingMainUITipsNode',c:f.tip}];f.api.on();
  let selected=0;
  const node={activeInHierarchy:true,getComponent:()=>({clickEvents:[
    {target:node,component:'NTitanBlessing',handler:'openBox'},
    {target:node,component:'March',handler:'onMarchClick'}]})};
  f.env.cc={Button:'Button'};
  f.scene.components.push({type:'NTitanBlessing',c:{node,mainNode:node,_tileEntity:{tileX:1,tileY:2},
    openBox(){selected++},onMarchClick(){assert.fail()}}});
  now=500;f.api.tick();assert.equal(selected,1);assert.equal(f.clicks(),0);
});
test('unknown map handler cannot click without confirmed position',()=>{
  const f=setup(),i=addIcon(f);f.api.on();i.advance(600);
  f.scene.components.push({type:'NTitanBlessing',c:{mainNode:{activeInHierarchy:true}}});
  f.api.tick();assert.equal(f.clicks(),0);assert.match(f.api.state().message,/직접 선택 미확인/);
});

for(const direct of [false,true])test('map fallback waits for march to pass and clicks once, direct='+direct,()=>{
  const f=setup(),i=addIcon(f);
  f.env.cc={view:{getVisibleSize:()=>({width:800,height:600})}};
  const node={activeInHierarchy:true,getBoundingBoxToWorld:()=>({x:360,y:260,width:80,height:80})};
  f.api.on();i.advance(600);
  f.scene.components.push({type:'NTitanBlessing',c:{mainNode:node,...(direct?{onClick(){}}:{})}});
  f.scene.blockers=[{...node}];
  f.api.tick();i.advance(2000);f.api.tick();i.advance(200);f.api.tick();
  assert.equal(f.clicks(),0);
  f.scene.blockers=[];f.api.tick();i.advance(200);f.api.tick();i.advance(400);f.api.tick();
  assert.equal(f.clicks(),1);
  f.panel._activityCfg.id=81200453;f.showPanel();f.api.tick();assert.equal(f.claims(),1);
});

for(const type of ['click','touchend'])test('dynamic treasure listener '+type+' opens a verified popup without canvas input',()=>{
  const f=setup(),i=addIcon(f);let events=0;
  const node={activeInHierarchy:true,hasEventListener:key=>key===type,emit(key){
    assert.equal(key,type);events++;f.panel._activityCfg.id=81200453;f.showPanel();
  }};
  f.api.on();i.advance(600);
  f.scene.components.push({type:'NTitanBlessing',c:{mainNode:node,_tileEntity:{extData:{uuid:'a'}}}});
  f.api.tick();f.api.tick();assert.equal(events,1);assert.equal(f.clicks(),0);
  assert.equal(f.claims(),1);assert.ok(f.api.state().message.includes(type+' 후 수령창 확인'));
});
