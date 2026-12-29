import { createWindowCleanup } from '../world-window-cleanup.js';
import { installUserInterruption } from '../rewards/user-interruption.js';

const POPUP = 'WorldTiTanBlessingTreasurePop';
const visible = n => !!n && n.activeInHierarchy === true && n.isValid !== false;
export const isTitanMapIcon = c => c?._data?.showUIType === 'ActivityTitanBlessing' &&
  c._data.icon === 'image/world_common/actUI/icon_TitanBlessingBtn' &&
  visible(c.icon?.node) && Number(c._activityId) > 0 && typeof c.onBtnClick === 'function';

export function inspectTitanScene(env) {
  const scene = env.cc?.director?.getScene?.(), stack = [scene], seen = new Set();
  const components = [], popups = [], closers = [], frames = [];
  while (stack.length && seen.size < 60000) {
    const n = stack.pop();
    if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
    seen.add(n);
    if (n.name === 'PopLayer') popups.push(...(n.children || []).filter(visible));
    for (const c of n._components || []) {
      if (c?.ownerDialogFrame && typeof c.close === 'function') closers.push(c);
      const type = env.cc?.js?.getClassName?.(c);
      if (type === 'DialogFrameComponent') frames.push(c);
      if (c && (/^(TitanBlessingMainUITipsNode|NTitanBlessing|WorldTiTanBlessingTreasurePop)$/.test(type) ||
        (type === 'NWorldUIActBtn' && isTitanMapIcon(c))))
        components.push({ type, c });
    }
    stack.push(...(n.children || []));
  }
  return { components, popups, closers, frames, sceneName: scene?.name || '' };
}

export function createTitanMapAutomation(env = globalThis, inspect = () => inspectTitanScene(env)) {
  let enabled = false, timer = null, pending = null, count = 0, message = '꺼짐';
  let nextSearchAt = 0;
  let navigation = null, generation = 0, unconfirmed = 0;
  let worldPrepared = false;
  const cleanup = createWindowCleanup(env);
  const receipts = new Map();
  const visited = new Set();
  const now = () => env.Date?.now?.() ?? Date.now();
  const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
    env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() ||
    env.TOPWAR_TRUCK_SCANNER?.state?.().running);
  let retryAt = 0;
  function retry(reason) {
    if (sequential) return off(reason);
    retryAt = now() + 5000;
    message = reason.replace(/( · |으로 | )중지/g, '') + ' · 5초 뒤 재확인';
  }
  function off(reason = '꺼짐') {
    retryAt = 0; enabled = false; message = reason; pending = null; generation++; navigation = null;
    if (timer !== null) env.clearInterval(timer);
    timer = null;
  }
  function remember(key) {
    visited.add(key);
    if (visited.size > 1000) visited.delete(visited.values().next().value);
  }
  let idle = false, sequential = false, yielding = false, closing = false;
  let emptySince=null, stale=0;
  function empty(){
    if(!sequential){ idle=true;return; }
    emptySince??=now();
    idle=now()-emptySince>=1800;
    if(idle)message='추가 지도 없음';
  }
  function tick() {
    idle = false;
    if (!enabled || now() < retryAt) return;
    try {
      if (busy()) {
        if (pending && sequential) off('다른 조사 실행으로 중지');
        else message = '다른 조사 종료 대기';
        return;
      }
      const { components, popups, closers = [], frames = [], sceneName } = inspect();
      const panels = components.filter(v => v.type === POPUP).map(v => v.c);
      const panel = panels[0];
      const units = components.filter(v => v.type === 'NTitanBlessing').map(v => v.c);
      for (const [uuid, receipt] of receipts) {
        const record = receipt.panel?._activityCfg?.extra?.rec_other_record;
        const received = record?.[uuid] || units.some(c =>
          String(c._tileEntity?.extData?.uuid) === uuid &&
          (c._activityCfg?.extra?.rec_other_record?.[uuid] || visible(c.receivedNode)));
        if (received) { stale=0;emptySince=null;count++; receipts.delete(uuid); }
        else if (now() > receipt.deadline) { unconfirmed++; receipts.delete(uuid); }
      }
      if (navigation) return;
      if (env.titanMapWorldOnly && env.TOPWAR_NAV?.detect?.()?.state !== 'WORLD') {
        retry('월드 화면에서 ON을 눌러주세요'); return;
      }
      const navState = env.TOPWAR_NAV?.detect?.()?.state;
      const hasSceneContext = sceneName !== undefined || !!env.TOPWAR_NAV;
      if (!env.titanMapWorldOnly && hasSceneContext &&
          !cleanup.step({ panels, closers, frames, popups }, worldPrepared ? panel : null)) {
        message = '열린 창 닫고 월드맵 준비 중'; return;
      }
      if (panels.length > 1) return retry('수령창이 여러 개여서 중지');
      if (hasSceneContext && (!worldPrepared || (navState ? navState !== 'WORLD' : sceneName !== 'NWorldMap'))) {
        if (typeof env.TOPWAR_NAV?.goto !== 'function') return retry('월드맵 이동 도구 준비 전');
        const run = generation;
        message = '월드맵으로 이동 중'; pending = null;
        const job = Promise.resolve().then(() => {
          if (!enabled || generation !== run) return;
          return env.TOPWAR_NAV.goto('WORLD', { timeout: 15000 });
        }).then(result => {
          if (!enabled || generation !== run) return;
          const arrived = env.TOPWAR_NAV?.detect?.()?.state;
          if (!result?.ok || (arrived && arrived !== 'WORLD')) retry('월드맵 이동 실패 · 실제 월드 화면 확인 필요');
          else { worldPrepared = true; message = '월드맵 진입 완료 · 지도 탐색 시작'; }
        }).catch(error => { if (enabled && generation === run) retry(`월드맵 이동 실패: ${error.message}`); })
          .finally(() => { if (navigation === job) navigation = null; });
        navigation = job;
        return;
      }
      if (yielding && !panel && !popups.length) {
        idle=!receipts.size;
        return;
      }
      if (panel) {
        // Never interact through a second, unrelated dialog.
        if (popups.length > 1) { message = '다른 창을 닫으면 계속합니다'; return; }
        const tile = panel._tileInfo, ext = tile?.extData, extra = panel._activityCfg?.extra;
        if (!ext?.uuid || !extra) return retry('지도 정보 확인 실패');
        if (pending?.source === 'icon' && Number(panel._activityCfg.id) !== pending.activityId)
          return retry('찾은 지도와 수령창 이벤트가 달라 중지');
        if (pending && pending.source !== 'icon' && (Number(tile.tileX) !== pending.x || Number(tile.tileY) !== pending.y))
          return retry('이동한 지도와 수령창 위치가 달라 중지');
        const uuid = String(ext.uuid);
        const inFlight = receipts.get(uuid);
        if (inFlight && now() < inFlight.closeAfter) return;
        if (sequential && (extra.rec_other_record?.[uuid] || visible(panel.btnRewarded) ||
            visible(panel.selfTip) || visited.has(uuid) || Number(extra.left)===0 ||
            Number(ext.receive_max)<=Number(ext.receive_cnt) || /^0+(:0+)*$/.test(String(panel.labEndTime?.string||'').trim()))) {
          if(!closing){
            closing=true;
            if(pending && !inFlight)stale=visited.has(uuid)?stale+1:0;
            yielding=Number(extra.left)===0 || stale>=3;
            remember(uuid);pending=null;emptySince=null;
            nextSearchAt=now()+600;
            message=yielding?'지도 추가 수령 불가 · 창 닫기':'다음 지도 재탐색';
            panel.close();
          }
          return;
        }
        if (extra.rec_other_record?.[uuid] || visible(panel.btnRewarded) || visible(panel.selfTip) || visited.has(uuid)) {
          message = '이미 처리했거나 내 지도 · 새 지도 대기';
          panel.close(); pending = null; nextSearchAt = now();
          return;
        }
        if (!(Number(extra.left) > 0)) return retry('이벤트 수령 가능 횟수가 없어 중지');
        if (!(Number(ext.receive_max) > Number(ext.receive_cnt))) {
          remember(uuid); message = '소진된 지도 · 다음 지도 대기';
          panel.close(); pending = null; nextSearchAt = now();
          return;
        }
        // The displayed countdown uses server time, avoiding client clock skew.
        const remaining = String(panel.labEndTime?.string || '');
        if (/^0+(:0+)*$/.test(remaining.trim())) {
          remember(uuid); pending=null; panel.close();
          nextSearchAt=now()+5000; message='만료된 지도 건너뜀'; return;
        }
        if (!visible(panel.btnReward) || typeof panel.onGetRewardClick !== 'function')
          return retry('수령 버튼을 확인하지 못했습니다');
        remember(uuid);
        emptySince=null;
        receipts.set(uuid, { panel, closeAfter: now() + 600, deadline: now() + 15000 });
        pending = null; nextSearchAt = now();
        message = '수령 요청 · 다음 지도 계속 탐색';
        panel.onGetRewardClick();
        return;
      }
      if (popups.length) { message = '열린 창을 닫으면 계속합니다'; return; }
      closing=false;
      if(sequential && receipts.size){message='지도 수령 확인 대기';return;}
      if (pending) {
        if (now() > pending.deadline) {
          pending = null;
          if(sequential && ++stale<3){nextSearchAt=now()+500;message='지도 응답 재확인';return;}
          nextSearchAt = now() + 30000;
          message = '지도 응답 지연 · 30초 후 재탐색';
          idle = true;
          return;
        }
        if (pending.source === 'icon' && now() >= pending.clickAt && pending.clicks < 20) {
          // The game's find-box response performs the move. Only select after a Titan map is loaded.
          if (!units.some(c => visible(c.mainNode))) { message = '지도 찾기 응답·지도 표시 대기'; return; }
          if (typeof env.TOPWAR?.clickCanvasCenter !== 'function') return retry('지도 클릭 도구 준비 전');
          pending.clicks++; pending.clickAt = now() + 400;
          pending.stage = 'popup'; message = '지도 선택 · 수령창 대기';
          env.TOPWAR.clickCanvasCenter();
        } else if (pending.source !== 'icon' && pending.stage === 'move' && now() >= pending.clickAt) {
          if (!units.some(c => visible(c.mainNode) &&
            Number(c._tileEntity?.tileX) === pending.x && Number(c._tileEntity?.tileY) === pending.y)) return;
          // Existing map-navigation helper centers the target; validate popup coordinates before claiming.
          if (typeof env.TOPWAR?.clickCanvasCenter !== 'function') return retry('지도 클릭 도구 준비 전');
          pending.stage = 'popup'; message = '지도 선택 · 수령창 대기';
          env.TOPWAR.clickCanvasCenter();
        }
        return;
      }
      if (now() < nextSearchAt) {
        idle = !sequential;
        message = '다음 지도 검색까지 ' + Math.ceil((nextSearchAt-now())/1000) + '초';
        return;
      }
      const icon = components.find(v => v.type === 'NWorldUIActBtn' && isTitanMapIcon(v.c))?.c;
      if (icon) {
        emptySince=null;
        pending = { source: 'icon', stage: 'move', activityId: Number(icon._activityId),
          clicks: 0, clickAt: now() + 400, deadline: now() + 15000 };
        message = '타이탄 지도 아이콘 클릭 · 지도 찾는 중';
        // Preserve the normal activity refresh and HERO_EQUIP_WISH_FIND_BOX request.
        icon.onBtnClick();
        return;
      }
      const tip = components.find(v => v.type === 'TitanBlessingMainUITipsNode' &&
        visible(v.c.mainNode) && v.c._data && (!sequential || !visited.has('tip:'+Number(v.c._data.x)+':'+Number(v.c._data.y)+':'+v.c._data.endTime)) && typeof v.c.onJumpToClick === 'function')?.c;
      if (!tip) { empty(); message = '보물 지도 아이콘 대기'; return; }
      const d = tip._data, x = Number(d.x), y = Number(d.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return retry('지도 좌표 확인 실패');
      const key = `tip:${x}:${y}:${d.endTime}`;
      if (visited.has(key)) { empty(); message = '다음 지도 아이콘 대기'; return; }
      emptySince=null;remember(key);
      pending = { stage: 'move', x, y, clickAt: now() + 400, deadline: now() + 12000 };
      message = '보물 지도 위치로 이동 중';
      tip.onJumpToClick();
    } catch (error) { retry(`오류로 중지: ${error.message}`); }
  }
  return {
    on(options = {}) { if (enabled) return;
      stale=0;emptySince=null;nextSearchAt=0;sequential=!!options.sequential; yielding=false; closing=false; idle=false; env.TOPWAR_GIFT_BOX_AUTO?.off?.('지도먹기 시작으로 OFF'); enabled = true; generation++; worldPrepared = false; cleanup.reset(); message = '월드맵·지도 확인 중'; timer = env.setInterval(tick, 200); tick(); },
    off, tick,
    state: () => ({ idle: enabled && idle, version: 4, enabled, message, count, waiting: receipts.size, unconfirmed,
      stage: navigation ? 'world' : pending?.stage || 'idle' })
  };
}

export function installTitanMapAutomation(env = globalThis, panelHandlesInput = false) {
  if (env.TOPWAR_TITAN_MAP_AUTO) return env.TOPWAR_TITAN_MAP_AUTO;
  const api = createTitanMapAutomation(env);
  const target = env.document;
  if (!panelHandlesInput && target?.addEventListener) installUserInterruption(target, {
    active: () => api.state().enabled,
    stop: event => {
      // Let the toggle's click handler turn OFF itself, avoiding OFF -> ON on the same click.
      if (event.target?.closest?.('#topwar-unified-control-panel-v26, [data-service-toggle]') || event.target?.closest?.('[data-titan-map-toggle]')) return;
      // Panel folding/edge-handle movement does not manipulate the game.
      if (event.target?.closest?.('#tw26-header, #tw26-slide-toggle, #tw-all-edge-handle, [data-titan-map-fold]')) return;
      api.off('사용자 조작으로 OFF');
    }
  });
  return env.TOPWAR_TITAN_MAP_AUTO = api;
}
