import test from 'node:test';
import assert from 'node:assert/strict';
import { createGiftBoxAutomation, inspectGiftScene, installGiftBoxAutomation } from '../src/features/gift-box/runtime.js';
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup() {
  let time = 100000, claims = 0, clicks = 0, moves = 0;
  const scene = { sceneName: 'NWorldMap', boxes: [], panels: [], frames: [] };
  const tile = { tileX: 1, tileY: 2, serverId: 3, extData: { marchIdStr: 'm', luckyBagNum: 0, endSecsTime: 9999 } };
  const cfg = { worldPopIcon: 'image/activity/ChipBlessing_WorldItemDrop/ItemDropBuilding' };
  const limit = { lastCount: 6, isHadReviced: false };
  const panel = { _tileInfo: tile, _uiCfg: cfg, getInfoLimit: () => limit,
    getBtn: { node: { activeInHierarchy: true }, interactable: true },
    residueNumLab: { string: '남은 선물 보상 수량: 8' }, timeLab: { string: '00:20:00' },
    close() { scene.panels = []; }, onClickGetReward() { claims++; scene.panels = []; } };
  const box = { _tileInfo: tile, _uiCfg: cfg, receivedTip: { activeInHierarchy: false }, timeLab: panel.timeLab };
  const env = { Date: { now: () => time }, setInterval: () => 1, clearInterval() {},
    TOPWAR: { clickCanvasCenter() { clicks++; }, async moveMapToStableUnified() { moves++; return { ok: true }; } } };
  const api = createGiftBoxAutomation(env, () => scene);
  return { env, scene, panel, box, limit, api, claims: () => claims, clicks: () => clicks, moves: () => moves, advance: ms => time += ms };
}
test('moves, selects, claims once and counts only confirmed receipt', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.tick(); assert.equal(f.moves(), 0);
  f.api.on(); await flush(); assert.equal(f.moves(), 1);
  f.advance(500); f.api.tick(); assert.equal(f.clicks(), 1);
  f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.claims(), 1); assert.equal(f.api.state().count, 0);
  f.api.tick(); assert.equal(f.claims(), 1);
  f.limit.isHadReviced = true; f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.api.state().count, 1);
});
test('received, exhausted, expired and other event gifts are never claimed', () => {
  for (const alter of [f => f.limit.isHadReviced = true, f => f.limit.lastCount = 0,
    f => f.panel.residueNumLab.string = '남은 선물 보상 수량: 0',
    f => f.panel.timeLab.string = '00:00:00', f => f.panel.getBtn.interactable = false,
    f => f.panel._uiCfg.worldPopIcon = 'other']) {
    const f = setup(); alter(f); f.api.on(); f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.claims(), 0);
  }
});
test('different bag at the same location never receives a claim', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.on(); await flush();
  f.panel._tileInfo = { ...f.panel._tileInfo, extData: { ...f.panel._tileInfo.extData, luckyBagNum: 1 } };
  f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.claims(), 0); assert.equal(f.api.state().enabled, true);
  assert.equal(f.scene.panels.length, 0);
  f.api.tick(); await flush(); assert.equal(f.moves(), 2);
});
test('OFF cancels queued movement and ignores completion of in-flight movement', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.on(); f.api.off(); await flush(); assert.equal(f.moves(), 0);
  let resolve;
  f.env.TOPWAR.moveMapToStableUnified = () => new Promise(r => resolve = r);
  f.api.on(); await flush(); f.api.off(); resolve({ ok: true }); await flush();
  f.advance(1000); f.api.tick(); assert.equal(f.clicks(), 0);
});
test('travel beyond 15 seconds keeps searching without resending; unconfirmed does not stop polling', () => {
  const f = setup(); f.api.on(); f.scene.panels = [f.panel]; f.api.tick();
  f.advance(31000); f.api.tick();
  assert.equal(f.api.state().waiting, 1); assert.equal(f.api.state().enabled, true);
  assert.equal(f.claims(), 1); assert.equal(f.api.state().count, 0);
  f.advance(90001); f.api.tick();
  assert.equal(f.api.state().unconfirmed, 1); assert.equal(f.api.state().enabled, true);
  f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.claims(), 1);
});
test('next box can be requested while troops are still collecting the previous box', async () => {
  const f = setup(); f.api.on(); f.scene.panels = [f.panel]; f.api.tick();
  f.advance(30000);
  const next = { ...f.box, _tileInfo: { ...f.box._tileInfo, extData: { ...f.box._tileInfo.extData, luckyBagNum: 1 } } };
  f.scene.boxes = [next]; f.api.tick(); await flush();
  assert.equal(f.moves(), 1); assert.equal(f.api.state().waiting, 1);
  f.advance(500); f.api.tick(); assert.equal(f.clicks(), 1);
});
test('a pooled popup reused for another gift cannot confirm the earlier gift', () => {
  const f = setup(); f.api.on(); f.scene.panels = [f.panel]; f.api.tick();
  f.panel._tileInfo = { ...f.panel._tileInfo, extData: { ...f.panel._tileInfo.extData, luckyBagNum: 2 } };
  f.limit.isHadReviced = true; f.scene.panels = [f.panel]; f.api.tick();
  assert.equal(f.api.state().count, 0); assert.equal(f.api.state().waiting, 1);
});

test('unrelated dialogs and other automation prevent requests', () => {
  const f = setup(); f.scene.panels = [f.panel]; f.scene.frames = [{}]; f.api.on(); assert.equal(f.claims(), 0);
  f.scene.frames = []; f.env.TOPWAR_RECOVERY = { hasActiveAutomation: () => true }; f.api.tick();
  assert.equal(f.claims(), 0); assert.equal(f.api.state().enabled, false);
});
test('scene inspector selects only verified robot gifts', () => {
  const f = setup(); const root = { children: [], _components: [f.box, f.panel] };
  const result = inspectGiftScene({ cc: { director: { getScene: () => root }, js: { getClassName: c => c === f.box ? 'WIItemDrop' : 'WorldItemDropPop' } } });
  assert.equal(result.boxes.length, 1); assert.equal(result.panels.length, 1);
});
test('trusted input stops automation but its toggle does not', () => {
  const listeners = new Map();
  const env = { setInterval: () => 1, clearInterval() {}, document: { addEventListener: (name, fn) => listeners.set(name, fn) },
    cc: { director: { getScene: () => ({ name: 'NWorldMap', children: [] }) } } };
  const api = installGiftBoxAutomation(env); assert.equal(installGiftBoxAutomation(env), api);
  api.on(); listeners.get('pointerdown')({ isTrusted: true, target: { closest: s => s === '[data-gift-box-toggle]' } });
  assert.equal(api.state().enabled, true);
  listeners.get('wheel')({ isTrusted: false }); assert.equal(api.state().enabled, true);
  listeners.get('wheel')({ isTrusted: true }); assert.equal(api.state().enabled, false);
});

test('obstacle popup is closed and target is recentered before another click', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.on(); await flush();
  f.advance(500); f.api.tick(); assert.equal(f.clicks(), 1);
  const frame = {}; let closed = 0;
  f.scene.frames = [frame]; f.scene.closers = [{ ownerDialogFrame: frame, close() {
    closed++; f.scene.frames = []; f.scene.closers = [];
  } }];
  f.api.tick(); assert.equal(closed, 1); assert.equal(f.clicks(), 1);
  f.api.tick(); await flush(); assert.equal(f.moves(), 2);
  f.advance(500); f.api.tick(); assert.equal(f.clicks(), 2);
  f.scene.panels = [f.panel]; f.api.tick(); assert.equal(f.claims(), 1);
});
test('persistent obstruction cools down without stopping and retries after 30 seconds', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.on(); await flush();
  for (let i = 0; i < 3; i++) {
    f.advance(16000); f.api.tick(); f.api.tick(); await flush();
  }
  assert.equal(f.api.state().enabled, true); assert.equal(f.moves(), 3);
  assert.equal(f.claims(), 0);
  f.advance(30001); f.api.tick(); await flush(); assert.equal(f.moves(), 4);
});
test('OFF after a bad selection cancels recovery movement', async () => {
  const f = setup(); f.scene.boxes = [f.box]; f.api.on(); await flush();
  f.advance(16000); f.api.tick(); f.api.tick(); f.api.off(); await flush();
  assert.equal(f.moves(), 1); assert.equal(f.clicks(), 0);
});
test('sequential mode yields after exhausted gift window closes',()=>{
  const f=setup();f.api.on({sequential:true});f.limit.lastCount=0;f.scene.panels=[f.panel];
  f.api.tick();assert.equal(f.scene.panels.length,0);assert.equal(f.claims(),0);
  f.api.tick();assert.ok(f.api.state().idle);
});
