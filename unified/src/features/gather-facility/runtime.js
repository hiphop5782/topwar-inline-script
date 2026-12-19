import { installUserInterruption } from '../rewards/user-interruption.js';

export const RESOURCE_TYPES = [{ type: 5, name: '석유' }, { type: 7, name: '식량' }, { type: 20, name: '오딘' }];
const visible = n => n?.activeInHierarchy === true && n.isValid !== false;
const zero = value => value != null && /^0+$/.test(String(value));
export function nearbyCandidates(rows, home, since, now = Date.now()) {
  const byPosition = new Map();
  for (const row of rows) {
    const time = Date.parse(row.time);
    if (Number(row.c) !== 901 || !Number.isFinite(time) || time < since || time > now + 1000 ||
        Number(row.serverId) !== home.serverId || ![4, 38].includes(Number(row.pointType)) ||
        row.x == null || row.y == null || !Number.isFinite(Number(row.x)) || !Number.isFinite(Number(row.y))) continue;
    const key = `${row.x}:${row.y}`;
    if (!byPosition.has(key) || Date.parse(byPosition.get(key).time) <= time) byPosition.set(key, row);
  }
  return [...byPosition.values()].filter(row => zero(row.r?.ownerId) && Number(row.r?.amount) > 0 &&
      Number(row.r?.expireTime) * 1000 > now)
    .map(row => ({ x: Number(row.x), y: Number(row.y), serverId: home.serverId,
      distance2: (Number(row.x) - home.x) ** 2 + (Number(row.y) - home.y) ** 2 }))
    .sort((a, b) => a.distance2 - b.distance2 || a.x - b.x || a.y - b.y);
}

export function resourcePopupMatches(popup, target, type) {
  const tile = popup?._tileInfo, resource = popup?._resInfo;
  return !!(visible(popup?.node) && visible(popup.nobodyPopNode) &&
    zero(tile?.extData?.ownerId) && !tile.extData.totem && resource && (!('ownerId' in resource) || zero(resource.ownerId)) &&
    Number(tile.tileX) === target.x && Number(tile.tileY) === target.y &&
    Number(tile.serverId) === target.serverId && (type == null || Number(resource.type) === type) &&
    Number(resource.amount) > 0);
}

export function sceneNodes(env, root = env.cc?.director?.getScene?.()) {
  const out = [], seen = new Set(), stack = [root];
  while (stack.length && seen.size < 60000) {
    const n = stack.pop();
    if (!n || seen.has(n) || !visible(n)) continue;
    seen.add(n); out.push(n); stack.push(...(n.children || []));
  }
  return out;
}

export function createGatherFacility(env = globalThis) {
  let running = false, cancelled = false, message = '준비', results = [], job = null;
  const now = () => Date.now();
  const read = type => sceneNodes(env).flatMap(n => n._components || []).find(c => env.cc.js.getClassName(c) === type);
  const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
    env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() ||
    env.TOPWAR_TRUCK_SCANNER?.state?.().running || env.TOPWAR_TITAN_MAP_AUTO?.state?.().enabled ||
    env.TOPWAR_MARCH_LIVE_TEST?.running);
  const safe = () => { if (cancelled) throw Error('사용자 중지'); if (busy()) throw Error('다른 자동화 실행으로 중지'); };
  const wait = ms => new Promise(resolve => env.setTimeout(resolve, ms));
  async function until(check, reason, timeout = 10000) {
    const end = now() + timeout;
    while (now() < end) { safe(); const value = check(); if (value) return value; await wait(150); }
    throw Error(reason);
  }
  function marches() {
    const ui = read('NWorldMapUIMyMarchComponent');
    const match = String(ui?.myMarchLabel?.string || '').match(/(\d+)\s*\/\s*(\d+)/);
    if (!match || Number(match[2]) <= 0) throw Error('빈 대열 수를 확인하지 못했습니다');
    const cells = (ui.cells || []).filter(c => c?._marchId);
    const ids = new Set(cells.map(c => String(c._marchId)));
    if (ids.size < Number(match[1])) throw Error('내 출정 대열 목록 로딩 중 · 잠시 후 다시 실행해 주세요');
    return { used: Number(match[1]), max: Number(match[2]), ids, cells };
  }
  function newMarch(before, target) {
    const current = marches();
    if (current.used <= before.used) return null;
    const fresh = current.cells.filter(c => !before.ids.has(String(c._marchId)));
    for (const cell of fresh) {
      const march = cell.getMarchInfo?.(cell._marchId);
      if (march && Number(march.target_tx) === target.x && Number(march.target_ty) === target.y)
        return String(cell._marchId);
    }
    return null;
  }
  async function closePopup() {
    const popup = read('NWorldResourcePopup');
    if (!popup) return;
    if (typeof popup.close !== 'function') throw Error('자원 팝업을 닫을 수 없습니다');
    safe(); popup.close();
    await until(() => !read('NWorldResourcePopup'), '자원 팝업 닫기 실패');
  }
  async function move(target, scale = 1) {
    safe();
    const result = await env.TOPWAR.moveMapToStableUnified(target.x, target.y, {
      serverId: target.serverId, scale, collectCache: false, maxRetries: 0, wait901Timeout: 3500
    });
    safe();
    if (result?.ok && result.source === 'network901') return;
    // An already-loaded viewport may return no new 901. Fresh candidates are
    // still restricted to the current BASE -> WORLD session, and every target
    // must match its live popup before any facility or dispatch action.
    const alreadyLoaded = result?.reason === 'no network 901 and no cache objects' &&
      Number(result.actualServerId) === target.serverId;
    if (!alreadyLoaded) throw Error('지도 이동 확인 실패');
  }
  async function open(target) {
    await closePopup(); await move(target);
    safe(); env.TOPWAR.clickCanvasCenter();
    const popup = await until(() => read('NWorldResourcePopup'), '자원지 팝업 확인 실패');
    return resourcePopupMatches(popup, target) ? popup : null;
  }
  function emitButton(node, handler, customData) {
    const button = node?.getComponent?.(env.cc.Button);
    const events = button?.clickEvents?.filter(e => e.handler === handler &&
      (customData == null || String(e.customEventData) === customData));
    if (!visible(node) || button?.interactable === false || events?.length !== 1)
      throw Error(`${handler}: 활성 버튼 연결 확인 실패`);
    safe(); env.cc.Component.EventHandler.emitEvents(events, { target: node, currentTarget: node });
  }
  async function dispatch(target, resource) {
    const before = marches();
    if (before.used >= before.max) throw Error('빈 대열이 없어 중지');
    const popup = await open(target);
    if (!resourcePopupMatches(popup, target, resource.type)) throw Error(`${resource.name}: 점유·자원 정보가 변경되어 중지`);
    const build = sceneNodes(env, popup.node).find(n => {
      const b = n.getComponent?.(env.cc.Button);
      return b?.clickEvents?.some(e => e.handler === 'onAttackBtnClick' && String(e.customEventData) === '1');
    });
    // customEventData=1 is the recorded facility button; 0 is ordinary gathering.
    emitButton(build, 'onAttackBtnClick', '1');
    const panel = await until(() => read('BattleEmPanel'), '시설 병력 설정 화면 확인 실패');
    if (!sceneNodes(env, panel.node).some(n => n._components?.some(c =>
      env.cc.js.getClassName(c) === 'MarchCreatTowerTipsComponent'))) throw Error('시설 건설용 출전 화면이 아닙니다');
    const quick = sceneNodes(env, panel.node).filter(n => n.name === 'quickArmyNode' &&
      n.getComponent?.(env.cc.Button)?.clickEvents?.some(e => e.handler === 'onClick'));
    if (quick.length !== 1) throw Error('빠른 출정 버튼을 하나로 확인하지 못했습니다');
    message = `${resource.name} · 빠른 출정`;
    emitButton(quick[0], 'onClick');
    await wait(1000); safe();
    // Some game versions dispatch directly from Quick; do not issue StartFight twice.
    let id = newMarch(before, target);
    if (!id && read('BattleEmPanel') === panel) {
      const params = panel.getBattleParams?.();
      if (!(params?.armyListNew?.some(unit => Number(unit.armyNum) > 0))) throw Error('빠른 출정 병력 편성 확인 실패');
      const button = panel.fightNode;
      emitButton(button, 'StartFight');
    }
    id ||= await until(() => !read('BattleEmPanel') && newMarch(before, target),
      `${resource.name}: 파견 결과 미확인 · 재파견하지 않고 중지`, 15000);
    results.push({ name: resource.name, type: resource.type, x: target.x, y: target.y,
      marchId: String(id), status: 'DISPATCH_CONFIRMED' });
  }
  async function locateHome() {
    message = '기지 진입 → 월드 중심 복귀';
    const base = await env.TOPWAR_NAV.goto('BASE', { timeout: 15000 }); safe();
    if (!base?.ok) throw Error('기지 진입 실패');
    const world = await env.TOPWAR_NAV.goto('WORLD', { timeout: 15000 }); safe();
    if (!world?.ok) throw Error('월드맵 복귀 실패');
    await wait(600); safe();
    // BASE -> WORLD centers on the player's own city. Read its tile from the
    // resulting popup instead of inferring a center from viewport bounds.
    env.TOPWAR.clickCanvasCenter();
    const found = await until(() => {
      const entries = sceneNodes(env).flatMap(n => n._components || []).map(component => ({
        component, tile: component.tileInfo
      })).filter(({ component, tile }) => env.cc.js.getClassName(component) === 'NWorldCityPopup' && component.ownerDialogFrame && typeof component.close === 'function' &&
        Number(tile?.type ?? tile?.pointType) === 1 && Number.isInteger(tile?.tileX) && Number.isInteger(tile?.tileY) &&
        Number(tile?.serverId) > 0);
      const coordinates = new Set(entries.map(({ tile }) => `${tile.serverId}:${tile.tileX}:${tile.tileY}`));
      return coordinates.size === 1 && entries[0];
    }, '월드 중심의 내 기지 좌표를 확인하지 못했습니다');
    const home = { x: found.tile.tileX, y: found.tile.tileY, serverId: Number(found.tile.serverId) };
    safe(); found.component.close();
    await until(() => !visible(found.component.node), '기지 팝업 닫기 실패');
    return home;
  }
  async function run() {
    safe();
    if (!env.TOPWAR?.moveMapToStableUnified || !env.TOPWAR?.clickCanvasCenter || !env.TOPWAR_NAV?.goto)
      throw Error('지도 이동 도구 준비 전');
    if (read('BattleEmPanel')) throw Error('열린 병력 설정 화면을 먼저 닫아 주세요');
    await closePopup();
    const since = now() - 1000;
    const home = await locateHome();
    message = '기지 주변 최신 자원지 확인'; await move(home, 0.27);
    const targets = nearbyCandidates(env.TOPWAR.objects(), home, since, now());
    const chosen = new Map();
    // Examine every closer unoccupied candidate before choosing a farther one.
    for (const target of targets) {
      safe(); message = `주변 자원 판별 · ${chosen.size}/3종`;
      const popup = await open(target);
      if (popup) {
        const type = Number(popup._resInfo.type);
        if (RESOURCE_TYPES.some(r => r.type === type) && !chosen.has(type)) chosen.set(type, target);
      }
      await closePopup();
      if (chosen.size === 3) break;
    }
    if (chosen.size !== 3) throw Error(`기지 주변 미점유 자원 부족: ${RESOURCE_TYPES.filter(r => !chosen.has(r.type)).map(r => r.name).join('·')}`);
    for (const resource of RESOURCE_TYPES) {
      message = `${resource.name} 시설 파견 준비`;
      await dispatch(chosen.get(resource.type), resource);
    }
    message = '3종 시설 파견 확인 완료 · 건설 완료는 게임에서 진행됩니다';
  }
  return {
    start() {
      if (running) return job;
      running = true; cancelled = false; results = [];
      job = run().catch(error => { message = `${error.message} · 확인 ${results.length}/3종`; })
        .finally(() => { running = false; });
      return job;
    },
    stop(reason = '사용자 중지') { cancelled = true; message = reason; },
    state: () => ({ running, message, results: results.map(r => ({ ...r })) })
  };
}

export function installGatherFacility(env = globalThis) {
  if (env.TOPWAR_GATHER_FACILITY) return env.TOPWAR_GATHER_FACILITY;
  const api = createGatherFacility(env);
  if (env.document?.addEventListener) installUserInterruption(env.document, {
    active: () => api.state().running,
    stop: () => api.stop('사용자 조작으로 중지')
  });
  return env.TOPWAR_GATHER_FACILITY = api;
}
