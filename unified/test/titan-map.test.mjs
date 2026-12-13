import test from 'node:test';
import assert from 'node:assert/strict';
import { createTitanMapAutomation } from '../src/features/titan-map/runtime.js';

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
