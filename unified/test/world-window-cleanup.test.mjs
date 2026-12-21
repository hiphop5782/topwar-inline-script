import test from 'node:test';
import assert from 'node:assert/strict';
import { createWindowCleanup } from '../src/features/world-window-cleanup.js';
import { createGiftBoxAutomation } from '../src/features/gift-box/runtime.js';
import { createTitanMapAutomation } from '../src/features/titan-map/runtime.js';
const flush = () => new Promise(resolve => setImmediate(resolve));
for (const [name, create] of [['gift', createGiftBoxAutomation], ['map', createTitanMapAutomation]]) {
  function fixture() {
    let time = 100000, state = 'BASE', moves = 0, claims = 0;
    const snapshot = { sceneName: 'Home', boxes: [], panels: [], components: [], popups: [], frames: [], closers: [] };
    const env = { Date: { now: () => time }, setInterval: () => 1, clearInterval() {},
      TOPWAR_NAV: { detect: () => ({ state }), async goto(target) {
        assert.equal(target, 'WORLD'); assert.equal(snapshot.frames.length, 0);
        assert.equal(snapshot.closers.length, 0); moves++; state = 'WORLD'; snapshot.sceneName = 'NWorldMap'; return { ok: true };
      } } };
    const api = create(env, () => snapshot);
    return { api, env, snapshot, moves: () => moves, claims: () => claims,
      advance: ms => time += ms, setState: value => state = value,
      panel() {
        const frame = {};
        const panel = { ownerDialogFrame: frame,
          onGetRewardClick() { claims++; }, onClickGetReward() { claims++; },
          close() { snapshot.frames = []; snapshot.closers = []; snapshot.panels = []; snapshot.components = []; } };
        snapshot.frames = [frame]; snapshot.closers = [panel];
        if (name === 'gift') snapshot.panels = [panel];
        else snapshot.components = [{ type: 'WorldTiTanBlessingTreasurePop', c: panel }];
        return panel;
      } };
  }
  test(`${name}: closes an already-open reward window before WORLD and waits`, async () => {
    const f = fixture(); f.panel(); f.api.on();
    assert.equal(f.claims(), 0); assert.equal(f.moves(), 0); assert.equal(f.snapshot.frames.length, 0);
    f.api.tick(); await flush(); f.api.tick();
    assert.equal(f.moves(), 1); assert.equal(f.api.state().enabled, true);
    assert.match(f.api.state().message, /대기/); assert.equal(f.claims(), 0);
  });
  test(`${name}: closes nested unrelated dialogs one at a time`, async () => {
    const f = fixture(), order = [];
    const frames = [{}, {}];
    f.snapshot.frames = [...frames];
    f.snapshot.closers = frames.map((frame, i) => ({ ownerDialogFrame: frame, close() {
      order.push(i); f.snapshot.frames.shift(); f.snapshot.closers.shift();
    } }));
    f.api.on(); assert.deepEqual(order, [0]); f.api.tick(); assert.deepEqual(order, [0]);
    f.advance(500); f.api.tick(); assert.deepEqual(order, [0, 1]);
    f.api.tick(); await flush(); f.api.tick(); assert.equal(f.moves(), 1);
  });
  test(`${name}: OFF during cleanup prevents remaining closes and movement`, async () => {
    const f = fixture(); let closes = 0;
    f.snapshot.closers = [{ close() { closes++; } }];
    f.api.on(); f.api.off(); f.advance(1000); f.api.tick(); await flush();
    assert.equal(closes, 1); assert.equal(f.moves(), 0);
  });
  test(`${name}: stuck dialogs time out instead of moving through them`, () => {
    const f = fixture(); f.snapshot.frames = [{}]; f.api.on(); f.advance(16000); f.api.tick();
    assert.equal(f.api.state().enabled, false); assert.match(f.api.state().message, /닫지 못해/); assert.equal(f.moves(), 0);
  });
  test(`${name}: successful navigation response without WORLD stops`, async () => {
    const f = fixture(); f.env.TOPWAR_NAV.goto = async () => ({ ok: true });
    f.api.on(); await flush(); assert.equal(f.api.state().enabled, false);
  });
  test(`${name}: OFF ignores late navigation completion`, async () => {
    const f = fixture(); let finish;
    f.env.TOPWAR_NAV.goto = () => new Promise(resolve => finish = resolve);
    f.api.on(); await flush(); f.api.off(); finish({ ok: true }); await flush(); f.api.tick();
    assert.equal(f.api.state().enabled, false); assert.equal(f.claims(), 0);
  });
}
test('cleanup preserves the active collection popup and closes only the overlay', () => {
  let closed = 0;
  const frame = {}, keep = { ownerDialogFrame: frame, close() { throw Error('must preserve'); } };
  const cleanup = createWindowCleanup();
  assert.equal(cleanup.step({ panels: [keep], closers: [keep], frames: [frame], popups: [{}] }, keep), true);
  const overlayFrame = {}, overlay = { ownerDialogFrame: overlayFrame, close() { closed++; } };
  assert.equal(cleanup.step({ panels: [keep], closers: [overlay, keep], frames: [overlayFrame, frame] }, keep), false);
  assert.equal(closed, 1);
});
test('cleanup uses the registered frame dismissal when no panel close exists', () => {
  let closed = 0;
  const cleanup = createWindowCleanup();
  cleanup.step({ frames: [{ onMaskNodeClick() { closed++; } }] });
  assert.equal(closed, 1);
});
