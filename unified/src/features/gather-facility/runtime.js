import {bestFit,fitPreset,timer,labeledTime} from './odin.js';
import { readProfessionCell } from './planning.js';

export const RESOURCE_TYPES = [{ type: 5, name: '석유' }, { type: 7, name: '식량' }, { type: 20, name: '오딘' }];
const visible = n => n?.activeInHierarchy === true && n.isValid !== false;
const zero = value => value != null && /^0+$/.test(String(value));
export function nearbyCandidates(rows, home, since, now = Date.now()) {
  const byPosition = new Map();
  for (const row of rows) {
    const time = Date.parse(row.time);
    if (Number(row.c) !== 901 || !Number.isFinite(time) || time < since || time > now + 1000 ||
        Number(row.serverId) !== home.serverId ||
        row.x == null || row.y == null || !Number.isFinite(Number(row.x)) || !Number.isFinite(Number(row.y))) continue;
    const key = `${row.x}:${row.y}`;
    if (!byPosition.has(key) || Date.parse(byPosition.get(key).time) <= time) byPosition.set(key, row);
  }
  return [...byPosition.values()].filter(row => [4, 38].includes(Number(row.pointType)) && zero(row.r?.ownerId) && Number(row.r?.amount) > 0 &&
      Number(row.r?.expireTime) * 1000 > now)
    .map(row => ({ x: Number(row.x), y: Number(row.y), serverId: home.serverId,
      itemId: String(row.r?.itemId ?? ''),
      resourceKey: `${home.serverId}:${row.x}:${row.y}:${row.r?.itemId ?? ''}:${row.r?.expireTime ?? ''}`,
      distance2: (Number(row.x) - home.x) ** 2 + (Number(row.y) - home.y) ** 2 }))
    .sort((a, b) => a.distance2 - b.distance2 || a.x - b.x || a.y - b.y);
}

// Exact IDs verified in captured resource popups; never infer type from ID ranges.
export function resourceTypeIndex(env, learned = new Map()) {
  const types = new Map([['506', 5], ['706', 7], ['1603', 20], ...learned]);
  const cache = env.cc?.loader?._cache;
  const roots = cache?._map ? Object.values(cache._map) : Object.values(cache || {});
  const stack = roots, seen = new Set();
  while (stack.length && seen.size < 60000) {
    const value = stack.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (!('value' in descriptor)) continue;
      const row = descriptor.value;
      if (!row || typeof row !== 'object') continue;
      if (row.resource_type != null && row.gather_speed != null) {
        const id = String(row.id ?? key), type = Number(row.resource_type);
        if (/^\d+$/.test(id) && Number.isFinite(type)) types.set(id, type);
      }
      if (!row.node && !row._components) stack.push(row);
    }
  }
  return types;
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

export function isFacilityDeployment(env, panel) {
  const nodes = sceneNodes(env, panel?.node);
  if (nodes.some(n => n._components?.some(c => env.cc.js.getClassName(c) === 'MarchCreatTowerTipsComponent'))) return true;
  const labels = nodes.flatMap(n => (n._components || []).filter(c =>
    ['cc.Label', 'cc.RichText'].includes(env.cc.js.getClassName(c))).map(c => String(c.string || '').replace(/\s/g, '')));
  return labels.includes('예상건설시간:') && labels.includes('건설필요자원:');
}

export function facilityCostConfirmButtons(env) {
  const normalize = value => String(value || '').replace(/<[^>]*>/g, '').replace(/\s/g, '');
  const buttons = new Set();
  // This game uses a TipsLayer ConfirmPanel without ownerDialogFrame.
  for (const dialog of sceneNodes(env).flatMap(n => n._components || []).filter(c =>
    env.cc.js.getClassName(c) === 'ConfirmPanel')) {
    const content = visible(dialog.richTextContent?.node)
      ? dialog.richTextContent.string : dialog.LabContent?.string;
    if (!/^시설을건설하려면(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[KMBT])?(?:식량|석유|골드)(?:이|가)필요합니다[.!。]?건설하시겠습니까[?？]?$/i.test(normalize(content))) continue;
    const node = dialog.BtnSure, button = node?.getComponent?.(env.cc.Button);
    const events = button?.clickEvents?.filter(e => e.handler === 'OnSureClick' && e.target === dialog.node);
    if (visible(node) && button?.interactable !== false && normalize(dialog.LabBtnSure?.string) === '확인' && events?.length === 1)
      buttons.add(node);
  }
  return [...buttons];
}

export function ownedResourceFacilities(items) {
  const found = new Map();
  for (const item of items) {
    const type = Number(item?._cfg?.produce_type), data = item?._data;
    if (!RESOURCE_TYPES.some(r => r.type === type) || Number(data?.pt?.pointType) !== 24) continue;
    if (data.bid == null || data.id == null || !Number.isInteger(data.pt.x) || !Number.isInteger(data.pt.y))
      throw Error('기존 시설 상세 정보 확인 실패');
    found.set(type, { type, x: data.pt.x, y: data.pt.y, serverId: Number(data.serverId),
      facilityId: String(data.id), remainingText: String(item.timeLeftLabel?.string || ''),
      underConstruction: visible(item.buildingNode) });
  }
  return found;
}

export function createGatherFacility(env = globalThis) {
  let running = false, cancelled = false, message = '준비', results = [], job = null, profession = null, facilityList = null;
  const rejected = new Set(), listRetriedTypes = new Set();
  const now = () => env.Date?.now?.() ?? Date.now();
  const read = type => sceneNodes(env).flatMap(n => n._components || []).find(c => env.cc.js.getClassName(c) === type);
  const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
    env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() ||
    env.TOPWAR_TRUCK_SCANNER?.state?.().running || env.TOPWAR_TITAN_MAP_AUTO?.state?.().enabled ||
    env.TOPWAR_MARCH_LIVE_TEST?.running);
  const safe = () => { managed?.signal.throwIfAborted(); if (cancelled) throw Error('사용자 중지'); if (busy()) throw Error('다른 자동화 대기 중'); };
  let interruptWait=null;
  const wait = async (ms,retry=false) => {
    if(!cancelled)await new Promise(resolve=>{
      const timer=env.setTimeout(resolve,ms);
      interruptWait=()=>{env.clearTimeout?.(timer);resolve();};
    });
    interruptWait=null;
    if(!retry){
      managed?.signal.throwIfAborted();
      if(cancelled)throw Error('사용자 중지');
    }
  };
  async function until(check, reason, timeout = 10000, retry = null) {
    let nextNotice = now() + timeout;
    for (;;) {
      safe();
      let value;
      try { value = check(); } catch (error) { message = error.message + ' · 다시 확인 중'; }
      if (value) return value;
      if (now() >= nextNotice) {
        if(managed||reason==='채집 화면 닫기 실패'||reason==='빠른 편성 후 병력 미확인'||reason==='빠른 출정 결과 미확인'||reason==='오딘 파견 미확인')throw Object.assign(Error(reason),{facilityBlocked:true});
        message = reason + ' · 계속 대기 중';
        if (retry) { safe(); await retry(); }
        nextNotice = now() + timeout;
      }
      await wait(150);
    }
  }
  function marches() {
    const ui = read('NWorldMapUIMyMarchComponent');
    const match = String(ui?.myMarchLabel?.string || '').match(/(\d+)\s*\/\s*(\d+)/);
    if (!match || Number(match[2]) <= 0) throw Error('빈 대열 수를 확인하지 못했습니다');
    const cells = (ui.cells || []).filter(c => c?._marchId && c.node?.active !== false);
    const ids = new Set(cells.map(c => String(c._marchId)));
    if (ids.size !== Number(match[1])) throw Error('내 출정 대열 목록 로딩 중 · 잠시 후 다시 실행해 주세요');
    return { used: Number(match[1]), max: Number(match[2]), ids, cells };
  }
  // Only regular march slots count. Use all available regular slots.
  const availableMarches=q=>Math.max(0,q.max-q.used);
  const fullMarchMessage='빈 대열 없음';
  function requireSlot(){
    safe();
    if(!availableMarches(marches()))throw Object.assign(Error(fullMarchMessage),{facilityBlocked:true});
  }
  function newMarch(before, target) {
    let current;
    try { current = marches(); } catch { return null; }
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
  const retryAfter = new Map();
  const position = target => target.serverId + ':' + target.x + ':' + target.y;
  async function open(target) {
    await closePopup(); await move(target);
    // Zooming in can replace a free resource with an occupied tile or tower.
    const stillFree = () => nearbyCandidates(env.TOPWAR.objects(), target, target.since, now())
      .some(row => row.resourceKey === target.resourceKey);
    if (!stillFree()) return null;
    safe(); env.TOPWAR.clickCanvasCenter();
    const started = now();
    const limit = target.hasAlternative ? 8000 : 25000;
    let popup;
    for (;;) {
      safe();
      popup = read('NWorldResourcePopup');
      if (popup) break;
      const elapsed = now() - started;
      if (!stillFree()) return null;
      if (elapsed >= limit) {
        retryAfter.set(position(target), now() + 60000);
        return null;
      }
      message = (target.label || '자원지') + ' (' + target.x + ', ' + target.y + ') · 팝업 대기 ' +
        Math.floor(elapsed / 1000) + '/' + limit / 1000 + '초';
      await wait(500);
    }
    return resourcePopupMatches(popup, target) ? popup : null;
  }
  function emitButton(node, handler, customData) {
    const button = node?.getComponent?.(env.cc.Button);
    const events = button?.clickEvents?.filter(e => e.handler === handler &&
      (customData == null || String(e.customEventData ?? '') === customData));
    if (!visible(node) || button?.interactable === false || events?.length !== 1)
      throw Error(`${handler}: 활성 버튼 연결 확인 실패`);
    safe(); env.cc.Component.EventHandler.emitEvents(events, { target: node, currentTarget: node });
  }
  async function closeFacilityList() {
    const list = read('ProfessionTowerListPrefabNew');
    if (!list) return;
    if (typeof list.close !== 'function') throw Error('시설 목록 닫기 연결 확인 실패');
    safe(); list.close();
    await until(() => !read('ProfessionTowerListPrefabNew'), '시설 목록 닫기 대기');
  }
  async function refreshOwnedFacilities(keepOpen = false) {
    safe(); message = '내 시설 목록 갱신';
    await closePopup();
    facilityList = { checked: false, types: [], openMethod: 'ALREADY_OPEN' };
    if (!read('ProfessionTowerListPrefabNew')) {
      const world = read('NWorldMapUIComponent');
      if (typeof world?.onBtnTowerListClick !== 'function') throw Error('필드 건물 목록 입구 확인 실패');
      const buttons = sceneNodes(env, world.node).filter(n => {
        const b = n.getComponent?.(env.cc.Button);
        return b?.interactable !== false && b?.clickEvents?.some(e => e.handler === 'onBtnTowerListClick');
      });
      safe();
      if (buttons.length === 1) {
        facilityList.openMethod = 'BUTTON';
        emitButton(buttons[0], 'onBtnTowerListClick');
      } else if (!buttons.length) {
        // The game's button is hidden when its local facility cache is empty.
        // Invoke the same verified entry handler so the server list is still refreshed.
        facilityList.openMethod = 'HANDLER_WHEN_HIDDEN';
        world.onBtnTowerListClick();
      } else throw Error('시설 명단 버튼을 하나로 확인하지 못했습니다');
    }
    const list = await until(() => read('ProfessionTowerListPrefabNew'), '필드 건물 목록 열기 실패');
    message = '시설 명단 열림 · 서버 목록 확인 중';
    const content = list.content;
    if (!content || typeof content.safetyDestroyAllChildren !== 'function' || typeof list.initData !== 'function' || typeof list.close !== 'function')
      throw Error('시설 목록 갱신 연결 확인 실패');
    const original = content.safetyDestroyAllChildren;
    let rendered = false;
    const observeRender = function(...args) {
      const value = original.apply(this, args);
      rendered = true;
      return value;
    };
    content.safetyDestroyAllChildren = observeRender;
    try {
      // initData requests GET_TOWER_LIST; initUI rebuilds content after the
      // game's UpdateMyProfessionalTowers response, including an empty list.
      safe(); list.initData();
      await until(() => rendered, '서버 시설 목록 갱신 확인 실패', 10000, () => list.initData());
      await wait(200); safe();
      const items = sceneNodes(env, content).flatMap(n => n._components || []).filter(c =>
        env.cc.js.getClassName(c) === 'ProfessionTowerItemNew');
      const actual = ownedResourceFacilities(items);
      facilityList = { ...facilityList, checked: true, checkedAt: now(), types: [...actual.keys()] };
      return actual;
    } finally {
      if (content.safetyDestroyAllChildren === observeRender) content.safetyDestroyAllChildren = original;
      if (!cancelled && !keepOpen && typeof list.close === 'function') {
        safe(); list.close();
        await until(() => !read('ProfessionTowerListPrefabNew'), '필드 건물 목록 닫기 실패');
      }
    }
  }
  function skipExisting(resource, facility) {
    if (results.some(r => r.type === resource.type)) return;
    results.push({ name: resource.name, type: resource.type, status: 'ALREADY_EXISTS',
      x: facility.x, y: facility.y, facilityId: facility.facilityId,
      underConstruction: facility.underConstruction, profession: 'MM' });
  }
  async function dispatch(target, resource, popup = null, manualBuild=false) {
    const before = marches();
    requireSlot();
    popup ||= await open(target);
    if (!resourcePopupMatches(popup, target, resource.type)) return false;
    const findBuild = current => {
      const matches=sceneNodes(env, current.node).filter(n => {
      const b = n.getComponent?.(env.cc.Button);
      const events=b?.clickEvents?.filter(e=>e.handler!=='playSound');
      return b?.enabled!==false&&b?.enabledInHierarchy!==false&&b?.interactable!==false&&
        events?.length===1&&events[0].handler==='onAttackBtnClick'&&String(events[0].customEventData)==='1';
      });
      return matches.length===1?matches[0]:null;
    };
    let build = findBuild(popup);
    if(manualBuild){
      for(let i=0;i<8&&!build;i++){
        await wait(200);safe();
        build=findBuild(popup);
      }
      if(!build||!resourcePopupMatches(popup,target,resource.type))
        throw Error(resource.name+' · 시설 건설 버튼 없음 또는 사용 불가 · 중지');
    }
    if (!build && !listRetriedTypes.has(resource.type)) {
      listRetriedTypes.add(resource.type);
      const actual = await refreshOwnedFacilities();
      if (actual.has(resource.type)) { skipExisting(resource, actual.get(resource.type)); return true; }
      popup = await open(target);
      if (!resourcePopupMatches(popup, target, resource.type)) return false;
      build = findBuild(popup);

    }
    if (!build) return false;
    // customEventData=1 is the recorded facility button; 0 is ordinary gathering.
    emitButton(build, 'onAttackBtnClick', '1');
    const panel = await until(() => read('BattleEmPanel'), '시설 병력 설정 화면 확인 실패');
    await until(() => read('BattleEmPanel') === panel && isFacilityDeployment(env, panel),
      '시설 건설 화면 확인 실패 · 직업과 출전 화면을 확인해 주세요', 8000);
    return quickDispatch(panel, before, target, resource, 'BUILD');
  }
  async function quickDispatch(panel, before, target, resource, action) {
    const preexisting = new Set(facilityCostConfirmButtons(env));
    const accepted = new Set();
    function confirmCost() {
      if (action !== 'BUILD') return false;
      const buttons = facilityCostConfirmButtons(env).filter(n => !preexisting.has(n) && !accepted.has(n));
      if (!buttons.length) return false;
      if (buttons.length !== 1 || accepted.size) throw Error('시설 건설 확인창이 반복되거나 여러 개여서 재확인 필요');
      const button = buttons[0], event = button.getComponent(env.cc.Button).clickEvents.find(e => e.handler === 'OnSureClick');
      requireSlot(); accepted.add(button); message = `${resource.name} · 건설 비용 확인`;
      emitButton(button, event.handler, String(event.customEventData ?? ''));
      return true;
    }
    const quick = await until(() => {
      const buttons = sceneNodes(env, panel.node).filter(n => n.name === 'quickArmyNode' &&
        n.getComponent?.(env.cc.Button)?.clickEvents?.some(e => e.handler === 'onClick'));
      return buttons.length === 1 && buttons[0];
    }, '빠른 출정 버튼 확인 실패');
    message = `${resource.name} · 빠른 출정`;
    requireSlot();
    emitButton(quick, 'onClick');
    await wait(1000); safe();
    const alreadyConfirmed = confirmCost();
    let id = newMarch(before, target);
    if (!id && !alreadyConfirmed && read('BattleEmPanel') === panel) {
      await until(() => panel.getBattleParams?.()?.armyListNew?.some(unit => Number(unit.armyNum) > 0),
        '빠른 출정 병력 편성 확인 실패');
      await until(() => visible(panel.fightNode) && panel.fightNode.getComponent?.(env.cc.Button)?.interactable !== false,
        '출정 버튼 준비 대기');
      requireSlot();
      emitButton(panel.fightNode, 'StartFight');
    }
    let closedAt;
    id ||= await until(() => {
      confirmCost();
      if (read('BattleEmPanel') || facilityCostConfirmButtons(env).length) { closedAt = null; return false; }
      const found = newMarch(before, target);
      if (found || action !== 'BUILD') return found;
      closedAt ??= now();
      if (now() - closedAt < 20000) return false;
      const current = marches();
      return current.cells.some(c => {
        if (before.ids.has(String(c._marchId))) return false;
        const info = c.getMarchInfo?.(c._marchId);
        return info?.target_tx == null || info?.target_ty == null;
      }) ? false : 'NO_MARCH';
    },
      `${resource.name}: 파견 결과 미확인 · 중복 파견 없이 결과 대기`, 15000);
    if (id === 'NO_MARCH') {
      const actual = await refreshOwnedFacilities();
      if (!actual.has(resource.type)) return false;
      skipExisting(resource, actual.get(resource.type));
      return true;
    }
    results.push({ resourceKey: target.resourceKey, name: resource.name, type: resource.type, x: target.x, y: target.y,
      marchId: String(id), status: 'DISPATCH_CONFIRMED', profession: profession?.role,
      action, troopMode: 'GAME_QUICK_DEPLOY', constructionCostConfirmed: accepted.size === 1 });
    return true;
  }
  function labels(root) {
    return sceneNodes(env, root).flatMap(n => (n._components || []).filter(c =>
      ['cc.Label', 'cc.RichText'].includes(env.cc.js.getClassName(c))).map(c =>
        String(c.string || '').replace(/<[^>]*>/g, '').replace(/\s/g, '')));
  }
  const positions=[1,2,3,11,12,13,21,22,23];
  const slotCache=new Map();
  let stopLearning=()=>{};
  function geometry(){
    const canvas=env.cc?.game?.canvas||env.document?.querySelector?.('#GameCanvas')||env.document?.querySelector?.('canvas');
    const rect=canvas?.getBoundingClientRect?.();
    if(!rect?.width||!rect.height)return null;
    const key='tw-odin-slots-v1-'+[rect.width,rect.height,canvas.width,canvas.height].join('-');
    if(!slotCache.has(key)){
      let data={};
      try{data=JSON.parse(env.localStorage?.getItem(key)||'{}')||{};}catch{}
      slotCache.set(key,data);
    }
    return {canvas,rect,key,data:slotCache.get(key)};
  }
  function learnSlots(panel,goalCount){
    stopLearning();
    const log=[];
    const update=text=>{
      message=text;
      log.push(text);
      slotReport='[슬롯 학습] '+log.slice(-8).join('\n')+'\n'+initialReport;
    };
    const initialReport=slotReport.slice(0,2800);
    const doc=env.document;
    if(!doc?.addEventListener||!geometry()){update('슬롯 위치 학습 불가 · 게임 캔버스 미확인');return;}
    const snapshot=()=>new Map((panel.getBattleParams?.()?.armyListNew||[]).filter(u=>+u.armyNum>0)
      .map(u=>[+u.pos,[+u.armyNum,String(u.armyId)].join(':')]));
    let active=true,serial=0,expiry;
    const down=e=>{
      if(!active||!e.isTrusted||running||read('BattleEmPanel')!==panel)return;
      const geo=geometry();
      if(!geo||e.target!==geo.canvas)return;
      const x=(e.clientX-geo.rect.left)/geo.rect.width,y=(e.clientY-geo.rect.top)/geo.rect.height;
      if(!(x>0&&x<1&&y>0&&y<1))return;
      const before=snapshot(),token=++serial;
      update('슬롯 위치 학습 · 클릭 감지 · 병력 변경 확인 중');
      const verify=attempt=>{
        if(!active||running||token!==serial||read('BattleEmPanel')!==panel)return;
        if(geometry()?.key!==geo.key){update('화면 크기 변경 · 슬롯을 다시 눌러 주세요');return;}
        const after=snapshot(),missing=[...before.keys()].filter(pos=>!after.has(pos));
        if(missing.length!==1||!positions.includes(missing[0])||[...after].some(([k,v])=>before.get(k)!==v)){
          if(attempt<8){env.setTimeout(()=>verify(attempt+1),150);return;}
          update('슬롯 저장 보류 · '+before.size+'→'+after.size+'칸 · 한 칸 해제 미확인');
          return;
        }
        for(const [k,v] of Object.entries(geo.data))if(v&&Math.hypot(v.x-x,v.y-y)<0.015)delete geo.data[k];
        geo.data[missing[0]]={x,y};
        let persistent=false;
        try{env.localStorage?.setItem(geo.key,JSON.stringify(geo.data));persistent=!!env.localStorage?.getItem(geo.key);}catch{}
        const soldiers=[...after.values()].reduce((sum,v)=>sum+Number(v.split(':')[0]),0);
        const saved=Object.keys(geo.data).length;
        update('병력 슬롯 '+missing[0]+' 확인 · '+saved+'/9칸 '+(persistent?'저장':'이번 접속만 저장')+' · 남은 병력 '+soldiers+'명 · '+(soldiers<=goalCount?'학습 중지 · 현재 편성은 직접 출정하세요':'다음 한 칸을 눌러 주세요'));
        if(soldiers<=goalCount)stopLearning();
      };
      env.setTimeout(()=>verify(0),250);
    };
    doc.addEventListener('pointerdown',down,true);
    stopLearning=()=>{active=false;doc.removeEventListener('pointerdown',down,true);env.clearTimeout?.(expiry);};
    expiry=env.setTimeout(()=>{if(active){stopLearning();update('슬롯 학습 시간 종료 · 확인된 위치만 저장');}},180000);
    update('슬롯 위치 학습 · '+goalCount+'명이 남을 때까지 병력을 1초 간격으로 한 칸씩 눌러 주세요. 다음 실행부터 적용됩니다.');
  }
  let managed=null,slotReport='',fullSkipped=0,shortSkipped=0;
  const ownSkipped=new Set();
  const coordinate=t=>[t.serverId,t.x,t.y].join(':');
  function hasOwnMarchButton(root){
    return sceneNodes(env,root).some(n=>{
      const b=n.getComponent?.(env.cc.Button);
      if(!b)return false;
      return (n.name==='btnReturn'&&b.clickEvents?.some(e=>e.handler==='onReturnBtnClick'))||
        labels(n).some(word=>/^(?:부대|대열)철수$/.test(word));
    });
  }
  function eventTime(sources,keys){
    for(const source of sources)for(const field of keys){
      const value=source?.[field];
      if(typeof value!=='number'&&typeof value!=='string')continue;
      const n=Number(value);
      const stamp=Number.isFinite(n)?(n<1e11?n*1000:n):Date.parse(value);
      if(stamp>=Date.UTC(2015,0,1)&&stamp<=now()+300000)return stamp;
    }
    return 0;
  }
  async function runCE(used,firstWorldReady=false) {
    if(!firstWorldReady){
      const world=await env.TOPWAR_NAV.goto('WORLD',{timeout:15000});safe();
      if(!world?.ok)throw Error('CE 월드맵 진입 실패');
    }
    const initial = marches();
    if (!availableMarches(initial)) throw Error('빈 대열 대기');
    let network=[];
    {
      const server=Number(env.TOPWAR.range?.()?.k);
      let world;
      try{world=env.TOPWAR.mapCtrl?.()?.getWorldMapDataInstance?.();}catch{}
      const lookup=(table,id)=>table instanceof Map?table.get(id)??table.get(String(id)):table?.[String(id)];
      for(const cell of initial.cells){
        const id=cell._marchId;
        let info;
        try{info=cell.getMarchInfo?.(id);}catch{}
        for(const m of [info,lookup(world?.model?.myMarch,id),lookup(world?.marches,id)]){
          if(m?.target_tx==null||m?.target_ty==null)continue;
          used.add([server,Number(m.target_tx),Number(m.target_ty)].join(':'));
          break;
        }
      }
      network=(env.TOPWAR_FACILITY_901?.recent()||[]).filter(r=>r.serverId===server&&server>0&&r.type===20&&!used.has(coordinate(r))).map(row=>{
        let raw;try{raw=JSON.parse(row.raw);}catch{}
        const time=eventTime([row,raw,raw?.r,raw?.extData],['createTime','create_time','buildTime','build_time','startTime']);
        return {...row,time};
      }).sort((a,b)=>b.time-a.time);
    }
    message = 'CE · 시스템 건물 메시지 확인';
    if (!read('TLChatMainPrefab')) {
      const chat = read('MainUIChatCompent');
      const buttons = sceneNodes(env, chat?.node).filter(n => n.getComponent?.(env.cc.Button)?.clickEvents?.some(e => e.handler === 'onOpenChat'));
      if(buttons.length!==1&&network.length){used.add(coordinate(network[0]));return visitOdin(network[0]);}
      if (buttons.length !== 1) throw Error('채팅 입구를 하나로 확인하지 못했습니다');
      emitButton(buttons[0], 'onOpenChat');
    }
    const chat = await until(() => read('TLChatMainPrefab'), '채팅 화면 진입 실패');
    const header = await until(() => read('TLChatHeadListPrefab'), '채팅 탭 확인 실패');
    // Channel 98 and the system main toggle were verified in the supplied snapshot.
    if (Number(header.currChannel) !== 98) {
      const toggle = header.mainToggles?.find(t => t.node?.name === 'system');
      safe();
      if (toggle && typeof header.onClickMainToggle === 'function') header.onClickMainToggle(toggle, 98);
      else if (typeof header.onClickSubToggle === 'function') header.onClickSubToggle(null, '98');
      else throw Error('시스템 탭 전환 기능 확인 실패');
    }
    await until(() => Number(header.currChannel) === 98, '시스템 탭 선택 확인 실패');
    const record = await until(() => read('NAllianceRecordChatView'), '시스템 건물 메시지 목록 확인 실패');
    if (record.filterPanel && typeof record.filterToggleClick === 'function') {
      if (!visible(record.filterPanel)) { safe(); record.filterToggleClick(); await wait(150); }
      const building = sceneNodes(env, record.filterPanel).find(n => {
        const b = n.getComponent?.(env.cc.Button);
        return b?.interactable !== false && b?.clickEvents?.some(e => e.handler === 'onToggle') &&
          labels(n).some(t => /^(건물|건물메시지)$/.test(t));
      });
      if (building) emitButton(building, 'onToggle');
      if (visible(record.filterPanel)) { safe(); record.filterToggleClick(); }
    }
    await wait(400);safe();
    const components=sceneNodes(env,record.node).flatMap(n=>n._components||[]);
    const views=components.filter(c=>typeof c.scrollToTop==='function');
    const view=views.length===1?views[0]:views.find(v=>v.content &&
      sceneNodes(env,v.content).some(n=>n._components?.some(c=>env.cc.js.getClassName(c)==='AllianceRecordChatCell')));
    if(view){
      view.stopAutoScroll?.();
      view.scrollToTop(0,false);
      await wait(350);safe();
    }
    const chatStarted=now();
    let previous='', stableSince=chatStarted;
    const target = await until(() => {
      const rows = sceneNodes(env, record.node).reverse().flatMap(n => n._components || [])
        .filter(c => env.cc.js.getClassName(c) === 'AllianceRecordChatCell');
      const choices=[];
      for (const cell of rows) {
        const text = labels(cell.node).join(' ');
        if (!/오딘/.test(text) || !/시설/.test(text)) continue;
        const positions = sceneNodes(env, cell.node).flatMap(n => n._components || [])
          .filter(c => env.cc.js.getClassName(c) === 'AllianceRecordChatCellPosClickEvent' &&
            Number(c.resultLen) === 1 && typeof c.posClick === 'function' &&
            c._targetX != null && c._targetY != null &&
            Number.isInteger(Number(c._targetX)) && Number.isInteger(Number(c._targetY)));
        if (positions.length !== 1) continue;
        const serverId = Number(env.TOPWAR.range?.()?.k);
        if (!(serverId > 0)) throw Error('현재 서버 확인 실패');
        if(used.has([serverId,Number(positions[0]._targetX),Number(positions[0]._targetY)].join(':')))continue;
        const box=cell.node.getBoundingBoxToWorld?.();
        const top=box ? box.y+(box.height||0) : undefined;
        choices.push({x:Number(positions[0]._targetX),y:Number(positions[0]._targetY),serverId,
          position:positions[0],top,node:cell.node});
      }
      if(choices.length){
        // Cocos world Y increases upwards. Without geometry retain forward sibling order.
        if(choices.every(c=>Number.isFinite(c.top))) choices.sort((a,b)=>b.top-a.top);
        else if(choices.every(c=>c.node.parent===choices[0].node.parent && Number.isFinite(c.node.y)))
          choices.sort((a,b)=>b.node.y-a.node.y);
        const signature=choices.map(coordinate).join('|');
        if(previous!==signature){previous=signature;stableSince=now();}
        return now()-stableSince>=450?choices[0]:null;
      }
      previous='';
      if(now()-chatStarted<1800)return null;
      return network[0]||'EMPTY';
    }, '현재 시스템 목록에서 좌표가 하나로 확인되는 오딘 시설 메시지를 찾지 못했습니다');
    if(target==='EMPTY'){
      safe(); chat.closeClick();
      await until(()=>!read('TLChatMainPrefab'),'채팅 닫기 실패');
      return false;
    }
    safe(); target.position?.posClick(null, '0');
    if (typeof chat.closeClick !== 'function') throw Error('채팅 닫기 기능 확인 실패');
    safe(); chat.closeClick();
    await until(() => !read('TLChatMainPrefab'), '채팅 닫기 실패');
    used.add(coordinate(target));
    return visitOdin(target);
  }
  function previewCapacity(root){
    const words=labels(root).map(s=>s.replace(/[,，]/g,''));
    const inline=words.map(w=>w.match(/부대용량[:：]?(\d+)\/(\d+)/)).filter(Boolean);
    const values=inline.length?inline:words.some(w=>/^부대용량[:：]?$/.test(w))
      ?words.map(w=>w.match(/^(\d+)\/(\d+)$/)).filter(Boolean):[];
    if(values.length!==1||+values[0][2]<=0)return null;
    return {used:+values[0][1],max:+values[0][2]};
  }
  function stationCapacity(root){
    const words=labels(root).map(w=>w.replace(/,/g,''));
    if(!words.some(w=>w.includes('유닛수량')))return null;
    const values=words.flatMap(w=>{
      const m=w.match(/^(?:유닛수량[:：]?)?(\d+)\/(\d+)$/);
      return m&&+m[2]>0&&+m[1]<=+m[2]?[+m[2]-Number(m[1])]:[];
    });
    return values.length===1?values[0]:null;
  }
  function stationDialog(previous,scope){
    const scene=env.cc.director.getScene();
    const matches=[];
    for(const n of sceneNodes(env,scope)){
      if(previous.has(n))continue;
      const b=n.getComponent?.(env.cc.Button);
      if(!b||!labels(n).includes('방어'))continue;
      const events=(b.clickEvents||[]).filter(e=>e.handler&&!/sound/i.test(e.handler));
      if(events.length!==1||/delete|remove|kick|recall|buy|attack/i.test(events[0].handler))continue;
      for(let root=n.parent;root&&root!==scene;root=root.parent){
        const free=stationCapacity(root);
        if(free==null)continue;
        matches.push({root,n,event:events[0],free});
        break;
      }
    }
    return matches.length===1?matches[0]:null;
  }
  async function dispatchStation(panel,target,deadline,free,before){
    stopLearning();slotReport='';
    const report=text=>{message=text;managed?.report(text);};
    const fail=text=>{throw Object.assign(Error(text),{facilityBlocked:true});};
    const check=()=>{
      safe();
      if(read('BattleEmPanel')!==panel||isFacilityDeployment(env,panel)||facilityCostConfirmButtons(env).length||
         Number(env.TOPWAR.range?.()?.k)!==target.serverId)fail('주둔 채집 편성 화면 변경');
    };
    const count=()=>{
      const params=panel.getBattleParams?.();
      return (params?.armyListNew||[]).reduce((sum,u)=>sum+Number(u.armyNum||0),Number(params?.extraArmy?.armyNum||0));
    };
    const timing=()=>{
      const tips=sceneNodes(env,panel.node).flatMap(n=>n._components||[]).find(c=>env.cc.js.getClassName(c)==='MarchBattleTipsComponent');
      const words=labels(panel.node);
      const travel=timer([tips,panel],['marchTimeLabel','moveTimeLabel','marchTimeLab','labMarchTime','marchCostTimeLabel','marchTime','moveTime','labMoveTime','labMarchCostTime','marchTimeText','marchTimeTxt','marchTimeLb'])??labeledTime(words,/^(?:예상)?(?:행군|이동|도착)시간/);
      const collect=timer([tips,panel],['collectTimeLabel','gatherTimeLabel','labCollectTime','collectTimeText'])??labeledTime(words,/^(?:예상)?채집시간/);
      return {travel,collect};
    };
    const controls=()=>sceneNodes(env,panel.node).flatMap(n=>{
      const b=n.getComponent?.(env.cc.Button);
      const events=b?.clickEvents?.filter(e=>e.handler&&!/sound/i.test(e.handler));
      return b&&b.enabled!==false&&b.interactable!==false&&events?.length===1?[{n,e:events[0]}]:[];
    });
    const press=({n,e})=>emitButton(n,e.handler,String(e.customEventData??''));
    const left=()=>Math.floor((deadline-now())/1000);
    check();
    const buttons=controls();
    const named=buttons.filter(({n,e})=>labels(n).some(w=>/^빠른채집(?:하기)?$/.test(w))&&!/buy|attack|delete|remove|startfight/i.test(e.handler));
    const quickIds=buttons.filter(({n,e})=>n.name==='quickArmyNode'&&e.handler==='onClick');
    const quick=quickIds.length?quickIds:named;
    if(quick.length!==1)fail('빠른 채집 버튼 '+quick.length+'개 · '+buttons.map(b=>b.n.name).join(', ').slice(0,160));
    if(left()<=5||!availableMarches(marches()))fail('시설 시간 또는 빈 대열 부족');
    // The station timer is populated only after quick formation.
    const preview=timing();
    if(preview.travel!=null&&left()<=preview.travel+5)fail('도착 전 시설 종료');
    report('방어 · 여유 '+free+'명 · 빠른 채집 편성');
    requireSlot();
    press(quick[0]);
    await wait(1000);safe();
    let fitted={};
    if(read('BattleEmPanel')===panel&&!newMarch(before,target)){
      check();
      report('주둔 채집 · 병력 및 예상 시간 확인 중');
      for(let i=0;i<24;i++){
        const value=timing();
        if(count()>0&&value.travel!=null&&value.collect>0)break;
        await wait(150);check();
      }
      const cap=free;
      let steps=0;
      for(;;){
        check();
        const troops=count(), {travel,collect}=timing();
        if(!Number.isInteger(troops)||troops<=0)fail('빠른 채집 편성 병력 미확인');
        if(travel==null||!collect)fail('주둔 채집 시간 미확인 · '+troops+'명 · '+labels(panel.node).join(' ').slice(0,180));
        const goal=left();
        if(goal<=travel+5)fail('도착 전 시설 종료');
        // Keep enough troops to exceed the full facility timer, even at an exact tie.
        if(collect<=goal){
          const reason='채집 시간 부족 · 예상 '+collect+'초 / 시설 '+goal+'초';
          const visited=new Set();
          let selected=false;
          for(let i=0;i<8;i++){
            check();
            const presets=controls().filter(({n,e})=>n.name==='normal'&&e.handler==='onPresetMarchBtnClick'&&
              n.parent?.parent?.name==='presetList'&&/^[0-7]$/.test(n.parent.name)&&!visited.has(n.parent.name));
            if(!presets.length)break;
            const choice=presets[0],id=choice.n.parent.name;
            visited.add(id);
            if(presets.filter(x=>x.n.parent.name===id).length!==1)continue;
            report('주둔 채집 · 저장 편성 '+(Number(id)+1)+' 확인');
            press(choice);
            await wait(1100);check();
            const n=count(),t=timing();
            if(Number(panel._PresetMarchNum)!==Number(id)||!Number.isInteger(n)||n<=0||n>cap||!bestFit([t],left()))continue;
            await wait(350);check();
            const again=timing();
            if(count()===n&&again.collect===t.collect&&bestFit([again],left())){
              fitted={troops:n,...again,left:left()};selected=true;break;
            }
          }
          if(selected)break;
          check();
          if(newMarch(before,target))fail('새 행군 감지 · 중복 파견 방지');
          const back=controls().filter(({n,e})=>n.name==='button'&&n.parent?.name==='Top'&&n.parent.parent===panel.node&&e.handler==='Back');
          if(back.length===1){
            press(back[0]);
            for(let i=0;i<24&&read('BattleEmPanel');i++)await wait(150);
            if(read('BattleEmPanel'))fail(reason+' · 편성창 닫기 미확인');
          }else if(typeof panel.close==='function')await dismiss(panel);
          else fail(reason+' · 뒤로가기 미확인');
          safe();
          lastSkip=reason;
          if(managed)managed.reason=reason;
          report(reason+' · 다음 시설 확인');
          return true;
        }
        const minimum=Math.floor(goal*troops/collect)+1;
        if(troops<minimum)fail('편성 부족 · '+troops+'명 / 목표 최소 '+minimum+'명');
        const noSmaller=(panel.getBattleParams()?.armyListNew||[]).filter(u=>+u.armyNum>0).every(u=>troops-Number(u.armyNum)<minimum);
        if(troops<=cap&&(collect<=goal+Math.max(300,goal*0.05)||troops===minimum||noSmaller)){
          fitted={troops,travel,collect,left:left()};
          break;
        }
        const params=panel.getBattleParams();
        const units=(params?.armyListNew||[]).map(u=>Number(u.armyNum)).filter(n=>n>0);
        const extra=Number(params?.extraArmy?.armyNum||0);
        const possible=new Set([extra]);
        for(const size of units.slice(0,9))for(const value of [...possible])possible.add(value+size);
        const goalCount=[...possible].filter(n=>n>=minimum&&n<=cap)
          .sort((a,b)=>Math.abs(a*collect/troops-goal)-Math.abs(b*collect/troops-goal))[0];
        if(!goalCount){
          const needed=Math.min(...[...possible].filter(n=>n>=minimum));
          fail('시설 여유 '+free+'명 · 슬롯 단위 최소 '+needed+'명 · 정원과 목표 시간에 맞는 편성 없음');
        }
        const inspected=[],seenSlots=[];
        for(const n of sceneNodes(env,panel.node)){
          const b=n.getComponent?.(env.cc.Button);
          const click=b?.clickEvents?.filter(e=>e.handler==='onItemClick')||[];
          if(!/^TroopsHeadItem(?:\s*\(\d+\))?$/i.test(n.name))continue;
          const path=[];
          for(let up=n.parent;up&&up!==panel.node&&path.length<12;up=up.parent)path.push(up.name);
          const nodes=sceneNodes(env,n);
          const num=nodes.find(child=>/^(num|armyNum|unitNum|count|numLabel|labNum)$/i.test(child.name));
          const text=num&&labels(num).find(w=>/^[x×]?\d[\d,]*$/i.test(w));
          const data=(n._components||[]).map(c=>c._data?.armyNum??c._itemData?.armyNum??c.armyNum).find(v=>v!=null);
          const size=Number(text?text.replace(/[^\d]/g,''):data);
          // A common hero/army container can wrap both grids. Only the nearest
          // specific branch and the item itself identify the slot type.
          const branch=path.find(name=>/^(?:army|troop|unit|hero)(?:Parent|Grid|Slots?|List|Layout)$/i.test(name));
          const army=/^(?:army|troop|unit)/i.test(branch||'')||nodes.some(c=>c.name==='levelArmy');
          const hero=path.some(v=>/^myHeroNode$/i.test(v))||/^hero/i.test(branch||'')||(!army&&nodes.some(c=>c.name==='levelHero')&&data==null);
          const reason=hero?'영웅':click.length!==1?'이벤트'+click.length:
            b.enabled===false||b.interactable===false||b.enabledInHierarchy===false?'비활성':
            path.some(name=>/^preset(?:Parent|List|Grid|Panel)$/i.test(name))?'저장편성':'후보';
          inspected.push(reason+' '+path.slice(0,3).join('/')+' '+(Number.isInteger(size)?size:'?')+' '+nodes.slice(1,9).map(c=>c.name).join(','));
          if(reason==='후보'&&size!==0)seenSlots.push({n,e:click[0],size,army});
        }
        const extraRows=[], groups=new Map();
        const kind=c=>env.cc.js.getClassName(c)||'';
        const addGroup=(key,row)=>{
          if(!groups.has(key))groups.set(key,[]);
          groups.get(key).push(row);
        };
        const occupied=(params?.armyListNew||[]).filter(u=>Number(u.armyNum)>0);
        const panelNodes=sceneNodes(env,panel.node);
        const layoutInfo=['편성 pos='+occupied.map(u=>u.pos).join(',')];
        const excluded=n=>{
          for(let up=n;up&&up!==panel.node;up=up.parent){
            if((up===panel.armyParent&&up.children?.length>9)||/^(?:myHeroNode|heroParent|heroSlot|heroGrid|heroList|preset.*|armyBag|armyInventory|Bottom|New ScrollView)$/i.test(up.name)||
              up._components?.some(c=>kind(c)==='BattleSelectArmyLayout'))return true;
          }
          return false;
        };
        // The deployable grid can be a node, a layout component or an array of slot components.
        const nodeOf=v=>v?.node||v;
        const gridRows=[];
        for(const key of ['armyParent','armyseled','armylayout']){
          if(key==='armyParent'&&panel.armyParent?.children?.length>9)continue;
          const ref=panel[key],root=nodeOf(ref);
          const list=Array.isArray(ref)?ref:root?.children||[];
          const keys=ref&&typeof ref==='object'&&!Array.isArray(ref)?Object.keys(ref).filter(k=>/army|slot|pos|item|grid|node|cell|list/i.test(k)).slice(0,12):[];
          layoutInfo.push(key+' '+(Array.isArray(ref)?'array':root?.name||typeof ref)+' ['+list.length+'] '+keys.join(','));
          const lists=[[key,list]];
          for(const k of keys)if(Array.isArray(ref[k]))lists.push([key+'.'+k,ref[k]]);
          if(!Array.isArray(ref)&&root&&panelNodes.includes(root)&&!excluded(root)){
            for(const sub of sceneNodes(env,root).slice(1,160)){
              if(sub.children?.length===9)lists.push([key+'/'+sub.name,sub.children]);
            }
          }
          for(const [name,items] of lists){
            const nodes=items.map(nodeOf);
            const sample=nodes.find(n=>n?.activeInHierarchy);
            if(sample)layoutInfo.push(name+' '+nodes.slice(0,10).map(n=>n?.name||'?').join(',')+' · '+(sample._components||[]).map(kind).join(',')+' · 子 '+(sample.children||[]).slice(0,10).map(n=>n.name).join(','));
            if(items.length!==9||new Set(nodes).size!==9||nodes.some(n=>!n||excluded(n)))continue;
            const group=[];
            for(let i=0;i<9;i++){
              const n=nodes[i];
              if(!panelNodes.includes(n)||!visible(n))continue;
              const model=items[i];
              const pos=model.pos??model._pos??model.armyPos;
              const record=pos!=null?occupied.find(u=>u.pos!=null&&+u.pos===+pos):null;
              const num=sceneNodes(env,n).find(c=>/^(num|armyNum|unitNum|count|numLabel|labNum)$/i.test(c.name));
              const text=num&&labels(num).find(w=>/^[x×]?\d[\d,]*$/i.test(w));
              const size=Number(text?text.replace(/[^\d]/g,''):model.armyNum??model._data?.armyNum??record?.armyNum);
              if(size===0||pos!=null&&!record&&occupied.every(u=>u.pos!=null))continue;
              const button=n.getComponent?.(env.cc.Button);
              if(button&&(button.enabled===false||button.interactable===false))continue;
              const events=button?.clickEvents||[];
              if(events.length){
                if(events.length===1&&/^(?:on)?(?:army|slot|unit|item|armyItem|armySlot)(?:btn)?click$/i.test(events[0].handler))group.push({n,e:events[0],size});
                continue;
              }
              if(n.hasEventListener?.('click')&&n.emit){group.push({n,listener:'click',size});continue;}
              const box=n.getBoundingBoxToWorld?.(),view=env.cc.view,sz=view?.getVisibleSize?.();
              if(!env.TOPWAR?.clickCanvasRatio||!sz||!box||!(box.width>0&&box.height>0)||box.width>sz.width*.45||box.height>sz.height*.45)continue;
              const origin=view.getVisibleOrigin?.()||{x:0,y:0};
              const x=(box.x+box.width/2-origin.x)/sz.width,y=1-(box.y+box.height/2-origin.y)/sz.height;
              if(x>0&&x<1&&y>0&&y<1)group.push({n,size,point:{x,y}});
            }
            const pts=group.filter(v=>v.point);
            if(pts.some((r,i)=>pts.slice(i+1).some(v=>Math.hypot(r.point.x-v.point.x,r.point.y-v.point.y)<0.01)))continue;
            if(group.length)gridRows.push([name,group]);
          }
        }
        for(const [key,group] of gridRows)groups.set(key,group);
        for(const n of panelNodes){
          if(excluded(n))continue;
          const comps=n._components||[];
          const model=comps.find(c=>/^(NBattleArmy|BattleArmyItem|BattleArmySlot|BattleEmArmyItem)$/.test(kind(c)));
          const id=model?kind(model):n.name;
          const path=[];
          for(let up=n;up&&up!==panel.node&&path.length<10;up=up.parent)path.push(up.name);
          if(path.some(name=>/^(?:myHeroNode|heroParent|heroSlot|heroGrid|heroList|preset.*|armyBag|armyInventory)$/i.test(name)))continue;
          const bound=n.getComponent?.(env.cc.Button);
          const click=(bound?.clickEvents||[]).filter(e=>/^(?:on)?(?:btn)?(?:item|army|slot|soldier|unit|troop|battleArmy|armyItem|armySlot)(?:btn)?(?:click|touchEnd)$/i.test(e.handler));
          const listener=['click','touchend'].find(k=>n.hasEventListener?.(k));
          const inArmy=path.some(name=>/army|soldier|troop|formation|grid|unit|slot/i.test(name));
          if(!model&&!inArmy)continue;
          if(!model&&!click.length&&!listener&&!/army|unit|soldier|slot/i.test(n.name))continue;
          const data=model?._data??model?.data??model;
          const pos=data?.pos??model?._pos??model?.armyPos;
          const record=pos==null?null:occupied.find(u=>u.pos!=null&&Number(u.pos)===Number(pos));
          const size=Number(data?.armyNum??model?._armyNum??record?.armyNum);
          const methods=model?[...Object.getOwnPropertyNames(Object.getPrototypeOf(model)||{}),...Object.keys(model)].filter(k=>/click|touch|remove|pos|num/i.test(k)).slice(0,9):[];
          const info=id+'@'+path.slice(0,3).join('/')+' '+(pos??'?')+'='+(size||'?')+' '+[listener,...(bound?.clickEvents||[]).map(e=>e.handler),...methods].filter(Boolean).join(',');
          if(model||listener||click.length)extraRows.unshift(info);else extraRows.push(info);
          if(bound&&(bound.interactable===false||bound.enabled===false||bound.enabledInHierarchy===false))continue;
          if(!model&&!/^(?:army|unit|soldier|troop|slot|grid|battleArmy)/i.test(n.name))continue;
          if(/hero|inventory|bag|preset|quick|list|scroll|shop|add|picker|template/i.test(n.name))continue;
          if(!model&&!record&&!path.some(v=>/^(?:myArmyNode|armyParent|armyGrid|armyLayout|armySlots|formationGrid)$/i.test(v)))continue;
          const exact=click.length===1&&click[0];
          const dynamic=!bound?.clickEvents?.length&&listener&&typeof n.emit==='function'&&(!bound||listener==='click');
          if(!exact&&!dynamic)continue;
          if(Number.isInteger(size)&&size<=0)continue;
          if(pos!=null&&occupied.every(u=>u.pos!=null)&&!record)continue;
          addGroup(model?kind(model):n.parent,{n,e:exact,listener:dynamic?listener:null,size,pos,army:true});
        }
        const byPos=new Map(occupied.map(u=>[Number(u.pos),Number(u.armyNum)]));
        const isFormation=byPos.size===occupied.length&&[...byPos.keys()].every(pos=>positions.includes(pos));
        const placements=new Map();
        const register=(pos,n)=>{
          if(!byPos.has(pos)||!visible(n)||excluded(n)||!env.TOPWAR?.clickCanvasRatio)return;
          const box=n.getBoundingBoxToWorld?.(),view=env.cc.view,size=view?.getVisibleSize?.();
          if(!box||!size||!(box.width>0&&box.height>0)||box.width>size.width*.45||box.height>size.height*.45)return;
          const origin=view.getVisibleOrigin?.()||{x:0,y:0};
          const x=(box.x+box.width/2-origin.x)/size.width,y=1-(box.y+box.height/2-origin.y)/size.height;
          if(x>0&&x<1&&y>0&&y<1)placements.set(pos,{n,pos,point:{x,y},size:byPos.get(pos),army:true});
        };
        if(isFormation){
          for(const key of ['armyseled','armylayout','formationNode','formationContainbgLayout']){
            const ref=panel[key],root=nodeOf(ref);
            if(!ref||excluded(root))continue;
            const methods=Object.getOwnPropertyNames(Object.getPrototypeOf(ref)||{}).filter(k=>/army|pos|select|click|touch|slot|grid|remove/i.test(k));
            layoutInfo.push(key+' 함수 '+methods.slice(0,18).join(',')+' · '+Object.keys(ref).filter(k=>!k.startsWith('_')).slice(0,22).join(','));
            const children=sceneNodes(env,root);
            layoutInfo.push(key+' 하위 '+children.slice(0,24).map(n=>n.name).join('/'));
            for(const n of children){
              const match=/^(?:pos|army|cell|grid|slot|unit|armypos|point)[_ -]?(\d+)$/i.exec(n.name);
              const model=(n._components||[]).find(c=>/army|soldier|slot|grid/i.test(kind(c))&&c.pos!=null);
              if(model||match)register(Number(model?.pos??match[1]),n);
            }
          }
          for(const n of sceneNodes(env)){
            const army=(n._components||[]).find(c=>kind(c)==='NBattleArmy');
            if(!army||excluded(n))continue;
            const pos=Number(army.pos??army._pos??army.armyPos??army._data?.pos);
            if(!byPos.has(pos))continue;
            const unit=occupied.find(u=>Number(u.pos)===pos);
            if(unit.armyId!=null&&String(unit.armyId)===String(army._army?.id)&&panelNodes.includes(n))register(pos,n);
          }
          const geo=geometry();
          if(geo&&env.TOPWAR?.clickCanvasRatio){
            for(const [pos,size] of byPos){
              const pt=geo.data[pos];
              if(pt&&pt.x>0&&pt.x<1&&pt.y>0&&pt.y<1)placements.set(pos,{pos,size,point:pt,learned:geo,army:true});
            }
          }
          const assigned=[...placements.values()];
          layoutInfo.push('위치 확인 '+[...placements.keys()].join(','));
          if(assigned.length&&!assigned.some((r,i)=>assigned.slice(i+1).some(v=>Math.hypot(r.point.x-v.point.x,r.point.y-v.point.y)<0.01))){
            const rows=[...byPos].map(([pos,size])=>placements.get(pos)||{pos,size,locked:true});
            if(assigned.length===byPos.size||!groups.size)groups.set('position',rows);
          }
        }
        const expectedCounts=units.slice().sort((a,b)=>a-b).join();
        for(const group of groups.values()){
          if(group.length!==units.length||group.length>9)continue;
          const uniformSize=new Set(units).size===1;
          const identified=group.map(slot=>({...slot,size:Number.isInteger(slot.size)?slot.size:uniformSize?units[0]:NaN}));
          if(identified.map(v=>v.size).sort((a,b)=>a-b).join()!==expectedCounts)continue;
          seenSlots.splice(0,seenSlots.length,...identified);
          break;
        }
        if(extra>0&&seenSlots.length===units.length+1)units.push(extra);
        const uniform=units.length===seenSlots.length&&new Set(units).size===1;
        const slots=seenSlots.map(slot=>!Number.isInteger(slot.size)&&uniform&&(slot.army||seenSlots.length===9)?
          {...slot,size:units[0]}:slot).filter(v=>Number.isInteger(v.size)&&v.size>0);
        const total=slots.reduce((sum,v)=>sum+v.size,0);
        const counts=slots.map(v=>v.size).sort((a,b)=>a-b);
        const expected=[...units].sort((a,b)=>a-b);
        if(!slots.length||slots.length>9||counts.join()!==expected.join()||(total!==troops&&total!==troops-extra)){
          const summary=[...new Set(extraRows.map(v=>v.replace(/ [0-9?]+=[0-9?]+ /,' ')))];
          const fields=Object.keys(panel).filter(k=>/army|slot|grid|troop|formation/i.test(k));
          const active=panelNodes.flatMap(n=>{
            const kinds=(n._components||[]).map(kind).filter(k=>/battle|army|unit|soldier|slot/i.test(k));
            const events=['click','touchend','touchstart'].filter(k=>n.hasEventListener?.(k));
            if(!kinds.length&&!events.length)return [];
            return [n.name+'@'+n.parent?.name+' '+[...kinds,...events].join(',')];
          });
          const detail=[...layoutInfo.slice(0,6),...summary.slice(0,6),fields.join(','),...active.slice(0,5)].join(' | ');
          const info='병력 슬롯 '+slots.length+'/'+inspected.length+'칸 · '+total+'/'+troops+'명 · 편성 '+expected.join(',')+' · '+detail.slice(0,340);
          slotReport=[info,...layoutInfo,'패널 '+fields.join(','),...new Set(active),...extraRows.slice(0,24),...inspected.slice(0,3)].join('\n').slice(0,3600);
          env.TOPWAR_FACILITY_901?.note(info);
          // Trimming is optional when quick formation already fits the station.
          // No slot was clicked here. Recheck the live timer and queue below.
          if(troops<=cap&&bestFit([{travel,collect}],goal)){
            fitted={troops,travel,collect,left:goal};
            report('슬롯 미확인 · 현재 편성 '+troops+'/'+cap+'명 · 시간 재검증');
            break;
          }
          if(isFormation)learnSlots(panel,goalCount);
          fail(message.startsWith('슬롯 위치 학습')?message:info);
        }
        // At most 512 combinations. Recompute from the actual timer after every removal.
        let best;
        for(let mask=0;mask<(1<<slots.length);mask++){
          if(slots.some((v,i)=>v.locked&&(mask&(1<<i))))continue;
          const remaining=troops-slots.reduce((sum,v,i)=>sum+((mask>>i)&1?v.size:0),0);
          if(remaining<minimum||remaining>cap)continue;
          const error=collect*remaining/troops-goal;
          if(error<=0)continue;
          if(!best||error<best.error)best={mask,error,remaining};
        }
        if(!best&&slots.some(v=>v.locked)){
          slotReport=layoutInfo.join('\n').slice(0,3600);
          learnSlots(panel,goalCount);fail('추가 병력 슬롯 위치 확인 필요');
        }
        if(!best)fail('슬롯 단위 편성 불가 · 목표 '+minimum+'~'+cap+'명 · '+slots.map(v=>v.size).join('/'));
        if(!best.mask){
          fitted={troops,travel,collect,left:left()};
          break;
        }
        if(++steps>9)fail('병력 슬롯 재확인 필요');
        const remove=slots.find((v,i)=>best.mask&(1<<i));
        report('주둔 채집 '+troops+'명 → '+best.remaining+'명 · '+remove.size+'명 슬롯 해제');
        if(remove.point){
          check();
          if(remove.learned&&geometry()?.key!==remove.learned.key)fail('화면 크기 변경');
          env.TOPWAR.clickCanvasRatio(remove.point.x,remove.point.y);
        }else if(remove.listener){
          const n=remove.n;
          const event={target:n,currentTarget:n,type:remove.listener,bubbles:false,stopPropagation(){},stopPropagationImmediate(){}};
          n.emit(remove.listener,remove.listener==='click'?n.getComponent?.(env.cc.Button)||event:event);
        }else press(remove);
        let updated=false;
        for(let i=0;i<16;i++){
          await wait(150);check();
          const current=count(),next=timing().collect;
          if(current===troops-remove.size&&next>0&&next<collect){
            if(remove.pos!=null&&panel.getBattleParams()?.armyListNew?.some(u=>+u.pos===remove.pos&&+u.armyNum>0))break;
            updated=true;break;
          }
        }
        if(!updated&&remove.learned){
          delete remove.learned.data[remove.pos];
          try{env.localStorage?.setItem(remove.learned.key,JSON.stringify(remove.learned.data));}catch{}
        }
        if(!updated&&isFormation)learnSlots(panel,goalCount);
        if(!updated)slotReport=layoutInfo.join('\n').slice(0,3600);
        if(!updated)fail('슬롯 해제 결과 미확인 · '+troops+'→'+count()+'명 · '+collect+'→'+timing().collect+'초');
      }
      check();
      await wait(350);check();
      const current=marches();
      if(!availableMarches(current)||newMarch(before,target)||count()!==fitted.troops||left()<=fitted.travel+5)fail('대열 또는 시설 상태 변경');
      const final=timing(), secondsLeft=left();
      if(count()!==fitted.troops||fitted.troops>free||!bestFit([final],secondsLeft))
        fail('주둔 채집 출정 보류 · 예상 '+(final.collect??'?')+'초 / 시설 '+secondsLeft+'초');
      fitted={...fitted,...final,left:secondsLeft};
      report('주둔 채집 '+fitted.troops+'명 출정 확인 중');
      requireSlot();
      emitButton(panel.fightNode,'StartFight');
    }
    for(let i=0;i<80;i++){
      safe();
      const id=!read('BattleEmPanel')&&newMarch(before,target);
      if(id){
        results.push({name:'오딘',type:20,x:target.x,y:target.y,marchId:id,status:'DISPATCH_CONFIRMED',action:'GATHER',free,...fitted});
        report('오딘 주둔 채집 '+(fitted.troops?fitted.troops+'명':'빠른 출정')+' 파견 확인');
        return true;
      }
      await wait(180);
    }
    fail('주둔 채집 결과 미확인 · 중복 출정 중지');
  }
  async function visitOdin(target){
    await move(target);
    safe(); env.TOPWAR.clickCanvasCenter();
    const popup = await until(() => sceneNodes(env).flatMap(n => n._components || []).find(c => {
      const tile = c._tileInfo ?? c.tileInfo ?? c._tileEntity;
      return c.ownerDialogFrame && visible(c.node) && Number(tile?.type ?? tile?.pointType) === 24 &&
        Number(tile.tileX) === target.x && Number(tile.tileY) === target.y && Number(tile.serverId) === target.serverId;
    }), '오딘 시설 팝업 위치 확인 실패');
    let deadline;
    const minimumFor=seconds=>Math.ceil(Math.max(0,seconds)*100/36000);
    const insufficient=c=>c&&(c.used>=c.max||(deadline&&c.max-c.used<minimumFor((deadline-now())/1000)));
    const skipOwn=async()=>{
      message='오딘 ('+target.x+','+target.y+') · 이미 내 부대 채집 중 · 다음 시설 확인';
      managed?.report(message);
      await dismiss(popup);
      ownSkipped.add(coordinate(target));
      return true;
    };
    const skipFull=async capacity=>{
      message='오딘 ('+target.x+','+target.y+') · 부대 용량 '+capacity.used+'/'+capacity.max+' · 만석 건너뜀';
      const free=capacity.max-capacity.used;
      if(free>0)message='주둔 여유 '+free+'명 · 목표 최소 '+minimumFor((deadline-now())/1000)+'명 · 다음 시설 확인';
      managed?.report(message);
      await dismiss(popup);
      if(free>0)shortSkipped++;else fullSkipped++;
      return true;
    };
    await wait(350);safe();
    if(hasOwnMarchButton(popup.node))return skipOwn();
    const capacity=previewCapacity(popup.node);
    if(capacity&&capacity.used>=capacity.max)return skipFull(capacity);
    if(managed||!target.position){
      const words=labels(popup.node);
      const tile=popup._tileInfo??popup.tileInfo??popup._tileEntity;
      const type=Number(popup._cfg?.produce_type??tile.extData?.produce_type);
      const left=timer([popup],['timeLeftLabel','leftTimeLabel','remainTimeLabel','countDownLabel','labEndTime'])??labeledTime(words,/^(?:시설)?(?:남은시간|잔여시간|남은기간)/);
      env.TOPWAR_FACILITY_901?.note('시설 '+coordinate(target)+' '+words.join(' '));
      const odin=type>0?type===20:words.some(w=>/오딘.*시설|시설.*오딘/.test(w));
      if(!odin||!(left>5)){
        message=!odin?'오딘 시설 여부 미확인':left==null?'시설 잔여 시간 미확인':'시설 잔여 시간 부족';
        if(managed)managed.report(managed.reason=message);
        await dismiss(popup);return true;
      }
      deadline=now()+left*1000;
    }
    if(!managed){
      const left=timer([popup],['timeLeftLabel','leftTimeLabel','remainTimeLabel','countDownLabel','labEndTime'])??labeledTime(labels(popup.node),/^(?:시설)?(?:남은시간|잔여시간|남은기간)/);
      if(left!=null)deadline=now()+left*1000;
    }
    if(!deadline){message='시설 잔여 시간 미확인 · 출정 보류';await dismiss(popup);return true;}
    if(insufficient(capacity))return skipFull(capacity);
    // The title and the action row may be populated on different frames.
    const existingDefense=stationDialog(new Set(),popup.node);
    let selected, diagnostic, previous, stationSeen=false;
    for(let attempt=0;!existingDefense&&attempt<20;attempt++){
      safe();
      if(!visible(popup.node))throw Error('오딘 시설 창이 닫혔습니다');
      if(hasOwnMarchButton(popup.node))return skipOwn();
      const candidates=[],rows=[];
      for(const n of sceneNodes(env,popup.node)){
        const button=n.getComponent?.(env.cc.Button);
        if(!button)continue;
        const words=labels(n);
        const station=[...words,words.join(''),[...words].reverse().join('')].some(w=>/^주둔채집(?:하기|시작)?$/.test(w));
        stationSeen ||= station;
        const events=button.clickEvents||[];
        const active=button.interactable!==false&&button.enabled!==false&&button.enabledInHierarchy!==false;
        const names=events.map(e=>e.handler+'('+String(e.customEventData??'').slice(0,8)+')');
        rows.push((active?'':'비활성 ')+n.name+' '+words.join('/').slice(0,30)+' '+names.join(','));
        if(!active||words.some(w=>/공격|건설|건축|구매|철거|회수|취소|가속|집결|약탈|수령|보상/.test(w)))continue;
        const exact=station||words.some(w=>/^(?:채집(?:하기|시작|하러가기|파견)?|자원채집|시설채집|gather(?:ing)?|采集|採集)$/i.test(w));
        const explicit=events.filter(e=>/^(?:on)?(?:btn)?(?:gather|gathering|stationGather|garrisonGather|startGather|collectResource|resourceCollect)(?:btn)?(?:click)?$/i.test(e.handler));
        const actions=events.filter(e=>e.handler&&!/^(?:on)?(?:playSound|clickSound|playClickSound|buttonSound)$/i.test(e.handler));
        const event=explicit.length===1?explicit[0]:exact&&actions.length===1?actions[0]:null;
        if(!event||/buy|purchase|build|createTower|recall|remove|destroy|reward|rally|speedup|cancel/i.test(event.handler))continue;
        if(/attack/i.test(event.handler)&&!(event.handler==='onAttackBtnClick'&&String(event.customEventData)==='0'&&exact))continue;
        if(!exact&&words.length&&!words.some(w=>/채집|gather/i.test(w)))continue;
        if(events.filter(e=>e.handler===event.handler&&String(e.customEventData??'')===String(event.customEventData??'')).length!==1)continue;
        candidates.push({node:n,event,station});
      }
      const eligible=stationSeen?candidates.filter(c=>c.station):attempt>=6?candidates:[];
      const match=eligible.length===1?eligible[0]:null;
      if(match&&previous?.node===match.node&&previous.event.handler===match.event.handler){
        selected=match;break;
      }
      previous=match;
      diagnostic=(stationSeen?'오딘 주둔 채집 후보 ':'오딘 채집 후보 ')+eligible.length+'개 · '+(rows.join(' | ')||'버튼 없음 · '+labels(popup.node).join(' ')).slice(0,440);
      await wait(150);
    }
    if(!selected&&!existingDefense){
      env.TOPWAR_FACILITY_901?.note(diagnostic);
      message=lastSkip=diagnostic;
      if(managed)managed.report(managed.reason=diagnostic);
      try{await dismiss(popup);}
      catch(error){
        safe();
        throw Object.assign(Error(diagnostic+' · '+error.message),{facilityBlocked:true});
      }
      return true;
    }
    const tile=popup._tileInfo??popup.tileInfo??popup._tileEntity;
    if(Number(tile?.type??tile?.pointType)!==24||Number(tile.tileX)!==target.x||
      Number(tile.tileY)!==target.y||Number(tile.serverId)!==target.serverId)throw Error('오딘 시설 위치 변경');
    const before = marches();
    if(managed&&!availableMarches(before)){await dismiss(popup);return false;}
    if (!availableMarches(before)) throw Error('빈 대열 대기');
    const event = selected?.event;
    message=selected?.station?'오딘 주둔 채집 · 병력 설정 열기':'오딘 시설 선택 · 병력 설정 열기';
    managed?.report(message);
    if(hasOwnMarchButton(popup.node))return skipOwn();
    const refreshed=previewCapacity(popup.node);
    if(insufficient(refreshed))return skipFull(refreshed);
    const beforeDefense=new Set(sceneNodes(env));
    if(selected)emitButton(selected.node, event.handler, String(event.customEventData ?? ''));
    let panel,defense;
    for(let i=0;i<65;i++){
      safe();
      panel=read('BattleEmPanel');
      if(panel)break;
      if(!defense){
        const dialog=existingDefense?stationDialog(new Set(),popup.node):stationDialog(beforeDefense);
        if(dialog){
          const secondsLeft=Math.floor((deadline-now())/1000);
          const minimum=minimumFor(secondsLeft);
          const alreadyHere=hasOwnMarchButton(dialog.root);
          if(alreadyHere||dialog.free<minimum||secondsLeft<=5){
            message=alreadyHere?'이미 내 부대 채집 중 · 창 닫는 중':'주둔 여유 '+dialog.free+'명 · 목표 최소 '+minimum+'명 · 창 닫는 중';
            managed?.report(message);
            if(existingDefense)await dismiss(popup);
            else {
              const scene=env.cc.director.getScene();
              const opened=()=>sceneNodes(env).includes(dialog.n);
              for(let root=dialog.root;root&&root!==scene&&!beforeDefense.has(root);root=root.parent){
                const owner=(root._components||[]).find(c=>c.ownerDialogFrame&&typeof c.close==='function');
                const closers=sceneNodes(env,root).flatMap(n=>{
                  const b=n.getComponent?.(env.cc.Button);
                  if(!b||b.interactable===false||b.enabled===false)return [];
                  return (b.clickEvents||[]).filter(e=>/^(?:on)?(?:btn)?(?:close|back)(?:btn)?(?:click)?$/i.test(e.handler)).map(e=>({n,e}));
                });
                safe();
                if(owner){owner.close();break;}
                if(closers.length===1){
                  const {n,e}=closers[0];
                  emitButton(n,e.handler,String(e.customEventData??''));break;
                }
                if(/(?:Panel|Popup|Pop|Dialog|Prefab)(?:New)?$/i.test(root.name)&&env.TOPWAR_NAV?.closeSalePanelByName){
                  await env.TOPWAR_NAV.closeSalePanelByName(root.name,{timeout:3000});break;
                }
              }
              for(let k=0;k<24&&opened();k++){await wait(150);safe();}
              if(opened())throw Object.assign(Error(message+' · 방어창 닫기 미확인'),{facilityBlocked:true});
              if(visible(popup.node)&&sceneNodes(env).includes(popup.node))await dismiss(popup);
            }
            if(alreadyHere)ownSkipped.add(coordinate(target));else if(dialog.free<=0)fullSkipped++;else shortSkipped++;
            message=alreadyHere?'내 채집 중 · 다음 시설 확인':'정원 부족 · 다음 시설 확인';
            return true;
          }
          if(dialog.n.getComponent(env.cc.Button).interactable!==false){
            defense=dialog;
            message='주둔 여유 '+dialog.free+'명 · 방어 선택';
            managed?.report(message);
            emitButton(dialog.n,dialog.event.handler,String(dialog.event.customEventData??''));
          }
        }
      }
      await wait(150);
    }
    if(!panel)throw Object.assign(Error(defense?'방어 후 편성창 미확인':'방어 버튼 또는 유닛 수량 미확인'),{facilityBlocked:true});
    if(defense){
      await wait(450);safe();
      try{return await dispatchStation(panel,target,deadline,defense.free,before);}
      catch(e){throw Object.assign(e,{facilityBlocked:true});}
    }
    await until(() => {
      const tips = sceneNodes(env, panel.node).flatMap(n => n._components || []).find(c =>
        env.cc.js.getClassName(c) === 'MarchBattleTipsComponent');
      return tips && !isFacilityDeployment(env, panel);
    }, '시설 채집용 출전 화면 확인 실패');
    {
      const report=text=>{message=text;managed?.report(text);};
      const skip=async reason=>{
        report(reason);
        guard();
        lastSkip=reason;
        if(managed)managed.reason=reason;
        await dismiss(panel);return true;
      };
      await wait(400);
      const guard=()=>{
        safe();
        if(Number(env.TOPWAR.range?.()?.k)!==target.serverId||read('BattleEmPanel')!==panel||isFacilityDeployment(env,panel)||facilityCostConfirmButtons(env).length)
          throw Error('채집 화면 변경');
      };
      const sample=()=>{
        const tips=sceneNodes(env,panel.node).flatMap(n=>n._components||[]).find(c=>env.cc.js.getClassName(c)==='MarchBattleTipsComponent');
        const words=labels(panel.node);
        const collect=timer([tips,panel],['collectTimeLabel','gatherTimeLabel','labCollectTime','collectTimeText'])??labeledTime(words,/^(?:예상)?채집시간/);
        const travel=timer([tips,panel],['marchTimeLabel','moveTimeLabel','marchTimeLab','labMarchTime','marchCostTimeLabel','marchTime','moveTime','labMoveTime','labMarchCostTime','marchTimeText','marchTimeTxt','marchTimeLb'])??labeledTime(words,/^(?:예상)?(?:행군|이동|도착)시간/);
        const fields=[tips,panel].flatMap(c=>Object.keys(c||{}).filter(k=>/time|duration/i.test(k)&&typeof c[k]?.string==='string').map(k=>k+'='+c[k].string));
        env.TOPWAR_FACILITY_901?.note('행군 '+(travel??'?')+'초 · 채집 '+(collect??'?')+'초 · '+fields.join(' ')+' · '+words.join(' '));
        return {travel,collect};
      };
      report('오딘 채집 · 저장 편성별 시간 확인');
      let fitted;
      try{fitted=await fitPreset(panel,deadline,{now,wait,guard,sample});}
      catch(e){safe();return skip(e.message);}
      guard();
      const latest=marches();
      if(!availableMarches(latest)){await dismiss(panel);return false;}
      const armed=()=>panel.getBattleParams?.()?.armyListNew?.some(u=>Number(u.armyNum)>0);
      const remaining=()=>Math.floor((deadline-now())/1000);
      let id=null;
      if(!fitted){
        const quick=sceneNodes(env,panel.node).filter(n=>n.name==='quickArmyNode'&&
          n.getComponent?.(env.cc.Button)?.clickEvents?.some(e=>e.handler==='onClick'));
        const preview=sample();
        const tooLate=remaining()<=(preview.travel??0)+5;
        if(quick.length!==1||tooLate||armed()||!(Number.isFinite(preview.collect)&&preview.collect>remaining())){
          return skip(quick.length!==1?'빈 편성 · 빠른 편성 버튼 미확인':'빠른 편성 예상 채집 시간 부족 또는 미확인');
        }
        report('빈 편성 · 오딘 채집 병력 자동 편성 중');
        requireSlot();
        emitButton(quick[0],'onClick');
        // Some clients dispatch on the quick button itself. Never send twice.
        await wait(1000);safe();
        await until(()=>newMarch(latest,target)||read('BattleEmPanel')!==panel||armed(),
          '빠른 편성 후 병력 미확인',5000);
        id=newMarch(latest,target);
        if(id||read('BattleEmPanel')!==panel){
          id=await until(()=>!read('BattleEmPanel')&&newMarch(latest,target),'빠른 출정 결과 미확인',15000);
          fitted={...preview,left:remaining(),troopMode:'GAME_QUICK_DEPLOY'};
        }else{
          guard();
          report('오딘 채집 · 편성 후 예상 시간 확인 중');
          for(let i=0;i<24;i++){
            const value=sample();
            if(value.travel!=null&&value.collect>0)break;
            await wait(150);guard();
          }
          fitted={...sample(),left:remaining(),troopMode:'GAME_QUICK_FORMATION'};
        }
      }
      if(!id){
        await until(()=>visible(panel.fightNode)&&panel.fightNode.getComponent?.(env.cc.Button)?.interactable!==false,
          '오딘 출정 버튼 준비 실패',4000);
        await wait(350);guard();
        const current=marches();
        if(!availableMarches(current)||newMarch(latest,target)||!armed()){
          report('대열 또는 편성 변경 · 중복 출정 방지');
          await dismiss(panel);return false;
        }
        const timing=sample(),left=remaining();
        if(!bestFit([timing],left))return skip('출정 보류 · 예상 채집 '+(timing.collect??'?')+'초 / 시설 '+left+'초');
        fitted={...fitted,...timing,left};
        report('오딘 출정 요청 · 새 대열 확인 중');
        requireSlot();
        emitButton(panel.fightNode,'StartFight');
        id=await until(()=>!read('BattleEmPanel')&&newMarch(current,target),'오딘 파견 미확인',15000);
      }
      results.push({name:'오딘',type:20,x:target.x,y:target.y,marchId:id,status:'DISPATCH_CONFIRMED',action:'GATHER',...fitted});
      report('오딘 '+(managed?.sent()??results.length)+'대열 파견 · 행군 '+(fitted.travel??'?')+'초 · 채집 '+(fitted.collect??'?')+'초 · 잔여 '+fitted.left+'초');
      return true;
    }
  }
  async function detectProfession() {
    message='사관학교 직업 확인';
    const fallback={role:'UNKNOWN',label:'직업 미확인 · 오딘 채집 적용'};
    const academyView=()=>read('ProfessionTalentMainNew');
    let role=null;
    try{
      safe();
      const base=await env.TOPWAR_NAV.goto('BASE',{timeout:15000});
      safe();
      if(!base?.ok)return fallback;
      if(!academyView()){
        const entries=sceneNodes(env).flatMap(n=>n._components||[]).filter(c=>
          env.cc.js.getClassName(c)==='BuildingItem' && Number(c.GroupId??c._GroupId)===7700 &&
          typeof c.ProfessionTalentNewClick==='function');
        if(entries.length!==1)return fallback;
        safe();entries[0].ProfessionTalentNewClick();
      }
      // One academy visit per session. Wait briefly for the title to load.
      for(let i=0;i<32;i++){
        safe();
        const cell=academyView()?.contentNode?.getChildByName?.('cell1')?.getComponent?.('ProfessionTalentMainItem');
        role=readProfessionCell(cell);
        if(role)break;
        await wait(150);
      }
    }catch{
      safe(); // Never turn an interruption into permission to dispatch.
    }finally{
      safe();
      const academy=academyView();
      if(academy && typeof academy.close==='function'){
        academy.close();
        for(let i=0;i<20 && academyView();i++)await wait(150);
      }
    }
    return role||fallback;
  }
  async function locateHome(baseReady = false) {
    message = '기지 진입 → 월드 중심 복귀';
    if (!baseReady) {
      const base = await env.TOPWAR_NAV.goto('BASE', { timeout: 15000 }); safe();
      if (!base?.ok) throw Error('기지 진입 실패');
    }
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
    const home = { x: found.tile.tileX, y: found.tile.tileY, serverId: Number(found.tile.serverId),
      playerId: found.tile.extData?.pid == null ? null : String(found.tile.extData.pid) };
    safe(); found.component.close();
    await until(() => !visible(found.component.node), '기지 팝업 닫기 실패');
    return home;
  }
  async function targetBuildEvidence(result, home, current) {
    const cell = current.cells.find(c => String(c._marchId) === result.marchId);
    const march = cell?.getMarchInfo?.(cell._marchId);
    if (march && (Number(march.returnStartTime) > 0 && Number(march.returnStartTime) <= now() / 1000 ||
        Number(march.target_tx) === home.x && Number(march.target_ty) === home.y))
      return 'RETURNING_WITHOUT_FACILITY';
    if (march && typeof cell.checkMarchGathering === 'function' && cell.checkMarchGathering(march))
      return 'GATHERING_WITHOUT_OWN_FACILITY';
    await move({ x: result.x, y: result.y, serverId: home.serverId });
    const towers = sceneNodes(env).flatMap(n => n._components || []).filter(c =>
      env.cc.js.getClassName(c) === 'NWorldModelTower');
    for (const tower of towers) {
      const tile = tower._tileInfo;
      if (Number(tile?.type) !== 24 || Number(tile.serverId) !== home.serverId ||
          Number(tile.tileX) !== result.x || Number(tile.tileY) !== result.y || !tile.extData?.id) continue;
      const owner = tile.extData.pid;
      if (home.playerId && owner != null && !zero(owner))
        return String(owner) === home.playerId ? null : 'OTHER_PLAYER_FACILITY';
      // Both server-list checks lack this type while a real tower exists at its destination.
      return 'TOWER_WITHOUT_OWN_LIST_ENTRY';
    }
    return null;
  }
  let lastSkip = "";
  const learnedTypes = new Map();
  async function fillWildOdin(used,remaining,report){
    const server=Number(env.TOPWAR.range?.()?.k);
    if(!(server>0)||typeof env.TOPWAR.objects!=='function'||read('BattleEmPanel'))return;
    const stop=msg=>{throw Object.assign(Error(msg),{facilityBlocked:true});};
    const rows=()=>env.TOPWAR.objects()||[];
    const since=now()-120000;
    const origin={serverId:server,x:0,y:0};
    if(!nearbyCandidates(rows(),origin,since,now()).length)return;
    const types=resourceTypeIndex(env,learnedTypes);
    const candidates=()=>nearbyCandidates(rows(),origin,since,now()).filter(r=>
      types.get(r.itemId)===20&&!used.has(position(r))&&Number.isInteger(r.x)&&Number.isInteger(r.y));
    report('시설 후보 소진 · 빈 오딘 자원지 확인');
    let sent=0;
    for(let i=0;i<20&&sent<remaining;i++){
      safe();
      if(!availableMarches(marches())||Number(env.TOPWAR.range?.()?.k)!==server)break;
      const list=candidates(),target=list[0];
      if(!target)break;
      used.add(position(target));
      const popup=await open({...target,since,hasAlternative:list.length>1,label:'빈 오딘'});
      const free=()=>resourcePopupMatches(popup,target,20)&&
        nearbyCandidates(rows(),origin,since,now()).some(r=>r.resourceKey===target.resourceKey);
      if(!free()){await closePopup();continue;}
      const unique=(root,handler,arg,name)=>{
        const matches=sceneNodes(env,root).filter(n=>{
          const b=n.getComponent?.(env.cc.Button);
          const events=b?.clickEvents?.filter(e=>!/^playSound$/i.test(e.handler));
          return (!name||n.name===name)&&b?.enabled!==false&&b?.enabledInHierarchy!==false&&b?.interactable!==false&&events?.length===1&&
            events[0].handler===handler&&(arg==null||String(events[0].customEventData)===arg);
        });
        return matches.length===1?matches[0]:null;
      };
      const gather=unique(popup.node,'onAttackBtnClick','0');
      if(!gather){await closePopup();continue;}
      const before=marches();
      if(!availableMarches(before)||!free()){await closePopup();break;}
      report('빈 오딘 '+target.x+','+target.y+' · 일반 채집 편성');
      emitButton(gather,'onAttackBtnClick','0');
      let panel;
      for(let j=0;j<30&&!panel;j++){await wait(150);safe();panel=read('BattleEmPanel');}
      if(!panel)stop('빈 오딘 · 편성창 미확인');
      const guard=()=>{
        safe();
        if(read('BattleEmPanel')!==panel||isFacilityDeployment(env,panel)||facilityCostConfirmButtons(env).length||
          Number(env.TOPWAR.range?.()?.k)!==server||!nearbyCandidates(rows(),origin,since,now()).some(r=>r.resourceKey===target.resourceKey))
          stop('빈 오딘 · 대상 또는 편성 변경');
      };
      const armed=()=>panel.getBattleParams?.()?.armyListNew?.some(u=>Number(u.armyNum)>0);
      await wait(600);guard();
      if(!sceneNodes(env,panel.node).some(n=>n._components?.some(c=>env.cc.js.getClassName(c)==='MarchBattleTipsComponent')))
        stop('빈 오딘 · 채집 편성 미확인');
      if(!armed()){
        const quick=unique(panel.node,'onClick',null,'quickArmyNode');
        if(!quick)stop('빈 오딘 · 빠른 편성 미확인');
        requireSlot();emitButton(quick,'onClick');
        await wait(1100);safe();
      }
      if(read('BattleEmPanel')===panel&&!newMarch(before,target)){
        guard();
        if(!armed()||!panel.fightNode||unique(panel.node,'StartFight')!==panel.fightNode)stop('빈 오딘 · 병력 또는 출정 버튼 미확인');
        requireSlot();emitButton(panel.fightNode,'StartFight');
      }
      let id;
      for(let j=0;j<80&&!id;j++){await wait(180);safe();if(!read('BattleEmPanel'))id=newMarch(before,target);}
      if(!id)stop('빈 오딘 · 파견 미확인 · 중복 출정 중지');
      results.push({name:'빈 오딘',type:20,x:target.x,y:target.y,marchId:id,status:'DISPATCH_CONFIRMED',action:'GATHER',wild:true});
      sent++;report('빈 오딘 '+sent+'대열 파견 확인');
    }
  }
  async function fillAvailable(free,offset,report,worldReady){
    ownSkipped.clear();
    fullSkipped=shortSkipped=0;
    const used=new Set(),limit=availableMarches(free);
    lastSkip='';
    const sent=()=>results.length-offset;
    while(sent()<limit){
      safe();
      const current=marches();
      if(!availableMarches(current))break;
      report('오딘 '+sent()+'/'+limit+'대열 파견 · 남은 '+availableMarches(current)+'대열 · 다음 시설 확인');
      const prev=used.size;
      if(!await runCE(used,worldReady)){
        if(!read('BattleEmPanel')&&!read('TLChatMainPrefab')&&availableMarches(marches())){
          try{await fillWildOdin(used,limit-sent(),report);}
          catch(error){throw Object.assign(error,{facilityBlocked:true});}
        }
        break;
      }
      if(used.size<=prev)throw Error('시설 좌표 중복 · 추가 출정 중지');
      worldReady=false;
      if(sent()<limit){
        report('오딘 '+sent()+'/'+limit+'대열 파견 · 대열 목록 갱신 중');
        await wait(650);safe();
      }
    }
    const estimated=results.slice(offset).filter(r=>!r.wild&&r.collect==null).length;
    const wild=results.slice(offset).filter(r=>r.wild).length;
    return message='오딘 '+sent()+'/'+limit+'대열 파견 확인'+(wild?' · 일반 오딘 '+wild+'곳':'')+(ownSkipped.size?' · 내 채집 중 '+ownSkipped.size+'곳 제외':'')+(fullSkipped?' · 만석 '+fullSkipped+'곳 제외':'')+(shortSkipped?' · 정원 부족 '+shortSkipped+'곳 제외':'')+(estimated?' · 채집 시간 미표시 '+estimated+'건':'')+(sent()<limit?' · '+(managed?.reason||lastSkip||'추가 파견 가능 시설 미확인'):'');
  }
  async function run(mode) {
    safe();
    if (!env.TOPWAR?.moveMapToStableUnified || !env.TOPWAR?.clickCanvasCenter || !env.TOPWAR_NAV?.goto)
      throw Error('지도 이동 도구 준비 전');
    if (read('BattleEmPanel')) throw Error('열린 병력 설정 화면을 먼저 닫아 주세요');
    await closePopup();
    if(!mode)profession ||= await detectProfession();
    safe();
    managed?.report(profession.label+(profession.role==='MM'?' · 미보유 시설 건설 확인':' · 오딘 채집 확인'));
    if(mode==='gather'||(!mode&&profession.role!=='MM')){
      const world=await env.TOPWAR_NAV.goto('WORLD',{timeout:15000});safe();
      if(!world?.ok)throw Error('CE 월드맵 진입 실패');
      const free=await until(()=>marches(),'일반 대열 목록 로딩',5000);
      if(!availableMarches(free))return message=fullMarchMessage+' · 사용 '+free.used+'/'+free.max;
      return fillAvailable(free,results.length,text=>{message=text;managed?.report(text);},true);
    }
    const since = now() - 1000;
    const home = await locateHome(false);
    const existing = await refreshOwnedFacilities();
    const completed = new Set([...existing.keys(), ...results.filter(r => r.status === 'DISPATCH_CONFIRMED').map(r => r.type)]);
    for (const resource of RESOURCE_TYPES) if (existing.has(resource.type)) skipExisting(resource, existing.get(resource.type));
    if (existing.size === 3) { message = '시설 3종 확인 완료'; return; }
    if(!availableMarches(marches()))return message=fullMarchMessage;
    const types = resourceTypeIndex(env, learnedTypes);
    const missingObserved = new Map();
    for (;;) {
      safe();
      await closeFacilityList();
      if (completed.size < 3) { message = '기지 주변 미보유 자원 확인'; await move(home, 0.27); }
      const targets = completed.size === 3 ? [] : nearbyCandidates(env.TOPWAR.objects(), home, since, now()).filter(target => {
        const type = types.get(target.itemId);
        return !(retryAfter.get(position(target)) > now()) && !rejected.has(target.resourceKey) && !!target.itemId && (type == null ||
          (RESOURCE_TYPES.some(r => r.type === type) && !completed.has(type)));
      }).sort((a, b) => Number(!types.has(a.itemId)) - Number(!types.has(b.itemId)));
      let unknownChecked = false;
      for (let index = 0; index < targets.length && completed.size < 3; index++) {
        const target = targets[index], knownType = types.get(target.itemId);
        if (knownType != null && (!RESOURCE_TYPES.some(r => r.type === knownType) || completed.has(knownType))) continue;
        if (knownType == null) {
          if (unknownChecked) continue;
          unknownChecked = true;
        }
        const queue = await until(() => marches(), '대열 정보 갱신 대기');
        if (!availableMarches(queue)) return message=fullMarchMessage;
        safe(); message = '미보유 자원 후보 확인 ' + (index + 1) + '/' + targets.length;
        target.since = since;
        target.label = RESOURCE_TYPES.find(r => r.type === knownType)?.name;
        target.hasAlternative = knownType != null && targets.slice(index + 1).some(t => types.get(t.itemId) === knownType);
        const popup = await open(target);
        if (!popup) { if (!(retryAfter.get(position(target)) > now())) rejected.add(target.resourceKey); await closePopup(); continue; }
        const type = Number(popup._resInfo?.type);
        if (target.itemId && Number.isFinite(type)) { learnedTypes.set(target.itemId, type); types.set(target.itemId, type); }
        const resource = RESOURCE_TYPES.find(r => r.type === type);
        if (resource && !completed.has(type)) {
          message = resource.name + ' 시설 파견 준비';
          if (await dispatch(target, resource, popup,mode==='build')) completed.add(type);
          else {
            if (!(retryAfter.get(position(target)) > now())) rejected.add(target.resourceKey);
            message = resource.name + ' · 건설 불가 자원 제외, 다음 후보 확인';
            await closePopup();
          }
        } else await closePopup();
      }
      if(completed.size<3 && !availableMarches(marches()))return message=fullMarchMessage;
      if (completed.size === 3 || results.some(r => r.status === 'DISPATCH_CONFIRMED' && !facilityList?.types.includes(r.type))) {
        for (;;) {
          const actual = await refreshOwnedFacilities(true);
          for (const resource of RESOURCE_TYPES) {
            if (actual.has(resource.type)) {
              completed.add(resource.type);
              skipExisting(resource, actual.get(resource.type));
            } else if (results.some(r => r.type === resource.type && r.status === 'ALREADY_EXISTS')) {
              results = results.filter(r => r.type !== resource.type);
              completed.delete(resource.type);
            }
          }
          if (RESOURCE_TYPES.every(r => actual.has(r.type))) {
            await closeFacilityList();
            message = '시설 3종 명단 확인 완료'; return;
          }
          const current = await until(() => marches(), '대열 정보 갱신 대기');
          let lost = false;
          for (const result of results.filter(r => r.status === 'DISPATCH_CONFIRMED')) {
            if (actual.has(result.type)) { missingObserved.delete(result.type); continue; }
            // A march may keep gathering after losing a simultaneous build.
            // Reconcile the real destination and two server-list responses, not just march existence.
            if (!missingObserved.has(result.type)) { missingObserved.set(result.type, now()); continue; }
            if (now() - missingObserved.get(result.type) < 20000) continue;
            const evidence = current.ids.has(result.marchId)
              ? await targetBuildEvidence(result, home, current) : 'MARCH_ENDED_WITHOUT_FACILITY';
            if (!evidence) continue;
            rejected.add(result.resourceKey);
            results = results.filter(r => r !== result);
            completed.delete(result.type); missingObserved.delete(result.type);
            message = result.name + ' · 내 시설 건설 실패 확인, 다른 자원지 선택';
            lost = true;
          }
          if (lost) { await closeFacilityList(); break; }
          if (completed.size < 3 && !availableMarches(current) && !missingObserved.size) { await closeFacilityList(); return message=fullMarchMessage; }
          if (completed.size < 3 && availableMarches(current)) {
            await wait(10000);
            break;
          }
          message = '파견 진행 중 · 실제 시설 명단 반영 대기';
          await wait(10000); safe();
        }
      } else {
        if(mode==='build')return message='건설 가능한 자원지 없음 · 중지';
        message = '다음 미점유 자원 대기 · 실패한 자원지는 제외';
        await wait(10000); safe();
      }
    }
  }

  async function dismiss(component){
    safe();
    if(typeof component.close==='function')component.close();
    else if(typeof component.ownerDialogFrame?.close==='function')component.ownerDialogFrame.close();
    else if(component.node?.name&&sceneNodes(env).filter(n=>n.name===component.node.name).length===1)
      await env.TOPWAR_NAV.closeSalePanelByName(component.node.name,{timeout:3000});
    await until(()=>!visible(component.node),'채집 화면 닫기 실패',3500);
  }
  return {
    async beginSession(signal,report){
      signal.throwIfAborted();
      if(running)throw Error('채집 실행 중');
      running=true;cancelled=false;profession=null;
      managed={signal,report};
      try{
        report('사관학교 직업 확인');
        const role=await detectProfession();
        safe();
        profession=role;
        report('직업 확인 · '+role.label);
        return Object.freeze({...role});
      }finally{running=false;managed=null;}
    },
    async runManaged(signal,report,sessionRole=null){
      if(running)throw Error('채집 실행 중');
      signal.throwIfAborted();
      if(read('BattleEmPanel')||read('TLChatMainPrefab'))throw Error('기존 창 열림');
      rejected.clear();retryAfter.clear();listRetriedTypes.clear();
      results=[];profession=sessionRole;facilityList=null;
      managed={signal,report,sent:()=>results.length};
      running=true;cancelled=false;
      try{
        await run();
        return (profession.role==='MM'?'기계전문가 · 건설':profession.role==='CE'?'전투정예 · 채집':profession.label)+' · '+message;
      }finally{running=false;managed=null;}
    },
    fillOdin(signal,report){return this.runManaged(signal,report);},
    start(request) {
      if (running) return job;
      const mode=request==='build'||request==='gather'?request:null;
      message='채집 준비 중'; running = true; cancelled = false; rejected.clear(); retryAfter.clear(); listRetriedTypes.clear(); results = []; profession = null; facilityList = null;
      job = (async () => {
        while (!cancelled) {
          try { if(mode==='build')message='시설 건설 준비 중'; await run(mode); return; }
          catch (error) {
            if (cancelled) return;
            if(mode==='build'){message=error.message;return;}
            if(error.facilityBlocked){if(!message.startsWith('슬롯 위치 학습'))message=error.message;return;}
            message = error.message + ' · 재확인 대기 중';
            await wait(3000,true);
          }
        }
      })().finally(() => { running = false; });
      return job;
    },
    stop(reason = '사용자 중지') { cancelled = true; message = reason; interruptWait?.(); },
    state: () => ({ version:"0.3.79", slotReport, running, managed:!!managed, message, profession, facilityList, results: results.map(r => ({ ...r })) })
  };
}

export function installGatherFacility(env = globalThis) {
  if (env.TOPWAR_GATHER_FACILITY) return env.TOPWAR_GATHER_FACILITY;
  const api = createGatherFacility(env);
  return env.TOPWAR_GATHER_FACILITY = api;
}
