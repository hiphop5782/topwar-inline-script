import { createWindowCleanup } from '../world-window-cleanup.js';
import { installUserInterruption } from '../rewards/user-interruption.js';

const ICON = 'image/activity/ChipBlessing_WorldItemDrop/ItemDropBuilding';
const visible = n => !!n && n.activeInHierarchy === true && n.isValid !== false;
export const isRobotGift = c => c?._uiCfg?.worldPopIcon === ICON && !!c._tileInfo?.extData;
export function giftKey(tile) {
  const e = tile?.extData;
  if (!e?.marchIdStr || e.luckyBagNum == null || !Number.isInteger(Number(e.luckyBagNum))) return null;
  return `${tile.serverId}:${tile.subMap ?? 0}:${e.marchIdStr}:${e.luckyBagNum}`;
}
export function inspectGiftScene(env) {
  const scene = env.cc?.director?.getScene?.(), stack = [scene], seen = new Set();
  const boxes = [], panels = [], frames = [], closers = [];
  while (stack.length && seen.size < 60000) {
    const n = stack.pop();
    if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
    seen.add(n); stack.push(...(n.children || []));
    for (const c of n._components || []) {
      const type = env.cc?.js?.getClassName?.(c);
      if (c?.ownerDialogFrame && typeof c.close === 'function') closers.push(c);
      if (type === 'WIItemDrop' && isRobotGift(c)) boxes.push(c);
      if (type === 'WorldItemDropPop') panels.push(c);
      if (type === 'DialogFrameComponent') frames.push(c);
    }
  }
  return { sceneName: scene?.name, boxes, panels, frames, closers };
}

export function createGiftBoxAutomation(env = globalThis, inspect = () => inspectGiftScene(env)) {
  let enabled = false, timer = null, generation = 0, task = null, pending = null;
  let worldPrepared = false;
  const cleanup = createWindowCleanup(env);
  let count = 0, unconfirmed = 0, message = '꺼짐';
  const receipts = new Map();
  const visited = new Set(), queue = new Map(), retries = new Map(), cooldowns = new Map();
  const now = () => env.Date?.now?.() ?? Date.now();
  const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
    env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() ||
    env.TOPWAR_TRUCK_SCANNER?.state?.().running || env.TOPWAR_TITAN_MAP_AUTO?.state?.().enabled);
  let retryAt = 0;
  function retry(reason) {
    if (sequential) return off(reason);
    retryAt = now() + 5000;
    message = reason.replace(/( · |으로 | )중지/g, '') + ' · 5초 뒤 재확인';
  }
  function off(reason = '꺼짐') {
    retryAt = 0; enabled = false; generation++; pending = null; task = null; queue.clear(); message = reason;
    if (timer !== null) env.clearInterval(timer);
    timer = null;
  }
  function remember(key) {
    visited.add(key); queue.delete(key);
    if (visited.size > 2000) visited.delete(visited.values().next().value);
  }
  function recover(reason) {
    if (!pending) return;
    const target = pending;
    const attempts = (retries.get(target.key) || 0) + 1;
    retries.set(target.key, attempts);
    pending = null;
    cleanup.reset();
    if (attempts >= 3) {
      cooldowns.set(target.key, now() + 30000);
      retries.delete(target.key);
      message = `${reason} · 다른 상자 탐색 후 30초 뒤 재시도`;
    } else message = `${reason} · 위치 재정렬 후 재시도 ${attempts}/3`;
  }
  function run(action, done) {
    const gen = generation;
    const job = Promise.resolve().then(() => {
      if (enabled && gen === generation && !busy()) return action();
    }).then(result => {
      if (!enabled || gen !== generation) return;
      if (busy()) return off('다른 조사 실행으로 중지');
      if (!result?.ok) return retry('지도 이동 확인 실패');
      done();
    }).catch(error => { if (enabled && gen === generation) retry(`오류로 중지: ${error.message}`); })
      .finally(() => { if (task === job) task = null; });
    task = job;
  }
  const expired = c => /^0+(:0+)*$/.test(String(c.timeLab?.string || '').trim());
  let idle = false, sequential = false, yielding = false, closing = false;
  function tick() {
    idle = false;
    if (!enabled || now() < retryAt) return;
    try {
      if (busy()) return off('다른 조사 실행으로 중지');
      const { sceneName, boxes, panels, frames = [], closers = [] } = inspect();
      for (const [key, r] of receipts) {
        // Request dispatch/closing the popup is not collection: troops must arrive.
        // Check the current matching popup, not a pooled popup reused for another box.
        const current = panels.find(c => giftKey(c._tileInfo) === key);
        const confirmed = current?.getInfoLimit?.()?.isHadReviced === true ||
          boxes.some(c => giftKey(c._tileInfo) === key && visible(c.receivedTip));
        if (confirmed) { count++; receipts.delete(key); }
        else if (now() > r.deadline) { unconfirmed++; receipts.delete(key); }
      }
      if (task) return;
      const panel = panels[0];
      const matchesTarget = panel && isRobotGift(panel) && (!pending ||
        (giftKey(panel._tileInfo) === pending.key && Number(panel._tileInfo.tileX) === pending.x && Number(panel._tileInfo.tileY) === pending.y));
      const wrongSelection = pending && (panel && !matchesTarget ||
        frames.some(f => f !== panel?.ownerDialogFrame) || closers.some(c => c !== panel && c.ownerDialogFrame !== panel?.ownerDialogFrame));
      if (wrongSelection) recover('장애물 또는 다른 대상 선택 감지');
      if (!cleanup.step({ panels, frames, closers }, worldPrepared && matchesTarget ? panel : null)) {
        message = '열린 창 닫고 월드맵 준비 중'; return;
      }
      const state = env.TOPWAR_NAV?.detect?.()?.state;
      const inWorld = state ? state === 'WORLD' : sceneName === 'NWorldMap';
      if (!worldPrepared || !inWorld) {
        pending = null;
        if (!env.TOPWAR_NAV?.goto) {
          if (!inWorld) return retry('월드맵 이동 기능 준비 전');
          worldPrepared = true;
        } else {
          message = '월드맵으로 이동 중';
          run(() => env.TOPWAR_NAV.goto('WORLD', { timeout: 15000 }), () => {
            const arrived = env.TOPWAR_NAV?.detect?.()?.state;
            if (arrived ? arrived !== 'WORLD' : inspect().sceneName !== 'NWorldMap') return retry('월드맵 진입 확인 실패');
            worldPrepared = true; message = '월드맵 진입 완료 · 상자 대기';
          }); return;
        }
      }
      if (panels.length > 1) return retry('상자 창이 여러 개여서 중지');
      // Keep the loaded neighborhood while moving between its boxes.
      for (const c of boxes) {
        const tile = c._tileInfo, key = giftKey(tile);
        if (!key || visited.has(key) || expired(c)) continue;
        if (visible(c.receivedTip)) { remember(key); continue; }
        if (![tile.tileX, tile.tileY, tile.serverId].every(v => v != null && v !== '' && Number.isFinite(Number(v)))) continue;
        if (queue.size < 200) queue.set(key, { key, x: Number(tile.tileX), y: Number(tile.tileY),
          serverId: Number(tile.serverId), subMap: Number(tile.subMap ?? 0), end: Number(tile.extData.endSecsTime) });
      }
      if (yielding && !panel) {
        idle=!receipts.size;
        return;
      }
      if (panel) {
        if (!isRobotGift(panel)) return retry('다른 종류의 상자 창 · 중지');
        const key = giftKey(panel._tileInfo), limit = panel.getInfoLimit?.();
        if (!key || !limit || !Number.isFinite(Number(limit.lastCount))) return retry('상자 수령 정보 확인 실패');
        if (pending && (pending.key !== key || pending.x !== Number(panel._tileInfo.tileX) || pending.y !== Number(panel._tileInfo.tileY)))
          return retry('이동한 상자와 수령창이 달라 중지');
        if(sequential && Number(limit.lastCount)<=0){
          if(!closing){closing=true;yielding=true;pending=null;message='일일 상자 횟수 소진';panel.close();}
          return;
        }
        if (Number(limit.lastCount) <= 0) return retry('일일 수령 가능 횟수 소진');
        if (typeof panel.close !== 'function') return retry('상자 창 닫기 기능 확인 실패');
        if (limit.isHadReviced || visited.has(key) || panel.getBtn?.interactable === false || expired(panel)) {
          remember(key); pending = null; panel.close(); message = '처리했거나 만료된 상자 건너뛰기'; return;
        }
        const remaining = String(panel.residueNumLab?.string || '').match(/(\d+)\s*$/);
        if (!remaining) { message = '남은 상자 보상 수량 확인 중'; return; }
        if (Number(remaining[1]) === 0) { remember(key); pending = null; panel.close(); return; }
        if (!visible(panel.getBtn?.node) || panel.getBtn.interactable !== true || typeof panel.onClickGetReward !== 'function')
          return retry('상자 수령 버튼 확인 실패');
        remember(key); retries.delete(key); cooldowns.delete(key); pending = null;
        if(sequential)yielding=true;
        receipts.set(key, { deadline: now() + 120000 });
        message = '상자 수령 요청 · 부대 도착 후 획득 확인'; panel.onClickGetReward(); return;
      }
      if (pending) {
        if (now() > pending.deadline) { recover('상자 선택 시간 초과'); return; }
        if (now() < pending.clickAt) return;
        if (!boxes.some(c => giftKey(c._tileInfo) === pending.key)) { message = '대상 상자 로딩 대기'; return; }
        if (typeof env.TOPWAR?.clickCanvasCenter !== 'function') return retry('지도 선택 기능 준비 전');
        pending.clickAt = now() + 700;
        env.TOPWAR.clickCanvasCenter(); message = '상자 선택 · 수령창 대기'; return;
      }
      for (const [key, row] of queue) if (Number.isFinite(row.end) && row.end * 1000 <= now()) queue.delete(key);
      const target = [...queue.values()].find(row => (cooldowns.get(row.key) || 0) <= now());
      if (!target) { idle = true; message = receipts.size ? '부대 도착·상자 획득 확인 중 · 새 상자 계속 탐색' : '다음 상자 대기 · 약 30초 간격으로 등장'; return; }
      if (!env.TOPWAR?.moveMapToStableUnified) return retry('지도 이동 기능 준비 전');
      message = '상자 위치로 이동 중';
      run(() => env.TOPWAR.moveMapToStableUnified(target.x, target.y, {
        serverId: target.serverId, subMap: target.subMap, scale: 1, collectCache: false
      }), () => { pending = { ...target, clickAt: now() + 400, deadline: now() + 15000 }; });
    } catch (error) { retry(`오류로 중지: ${error.message}`); }
  }
  return {
    on(options = {}) { if (enabled) return;
      sequential=!!options.sequential; yielding=false; closing=false; idle=false;
      env.TOPWAR_TITAN_MAP_AUTO?.off?.('상자먹기 시작으로 OFF');
      enabled = true; generation++; worldPrepared = false; cleanup.reset(); message = '월드맵·상자 확인 중';
      timer = env.setInterval(tick, 200); tick();
    }, off, tick,
    state: () => ({ idle: enabled && idle, enabled, message, count, unconfirmed, waiting: receipts.size, queued: queue.size })
  };
}
export function installGiftBoxAutomation(env = globalThis) {
  if (env.TOPWAR_GIFT_BOX_AUTO) return env.TOPWAR_GIFT_BOX_AUTO;
  const api = createGiftBoxAutomation(env);
  if (env.document?.addEventListener) installUserInterruption(env.document, {
    active: () => api.state().enabled,
    stop: event => {
      if (event.target?.closest?.('#topwar-unified-control-panel-v26, [data-service-toggle]') || event.target?.closest?.('[data-gift-box-toggle]')) return;
      api.off('사용자 조작으로 OFF');
    }
  });
  return env.TOPWAR_GIFT_BOX_AUTO = api;
}
