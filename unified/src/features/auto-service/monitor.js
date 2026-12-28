import {inspectProfile} from './profile.js';
import { captureMarch } from './march-diagnostic.js';
import { inspectEvents } from './events.js';
import { sceneNodes } from '../gather-facility/runtime.js';

const received = new Set();
export function recordCityReward(key) { received.add(key); }

function labels(node) {
  return (node._components || []).flatMap(c => typeof c?.string === 'string'
    ? [c.string.replace(/<[^>]*>/g, '').trim()] : []);
}

function marchActivity(m,now) {
  if (!m) return '';
  const left = end => {
    const n=Math.floor(Number(end)-now);
    if (!(n>0 && Number.isFinite(n))) return '';
    return ' · '+[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
  };
  if (m.returnStartTime>0 && m.returnStartTime<=now && m.returnArriveTime>now)
    return '귀환 중'+left(m.returnArriveTime);
  if (+m.marchType===26 && +m.marchState===5 && m.gatherStartTime>0 &&
      m.gatherStartTime<=now && m.gatherSpeed>0 && m.returnStartTime>now)
    return '채집 중'+left(m.returnStartTime);
  if (+m.autoHunt===1) {
    const until=+m.marchType===42 && +m.marchState===13 ? left(m.ctnTime) : '';
    return '자동 사냥'+(until ? until+' (화면 타이머)' : '');
  }
  return '';
}

export function readMarch(ui, dispatches = [], now=Math.floor(Date.now()/1000)) {
  const ratio = ui?.myMarchLabel?.string?.match(/(\d+)\s*\/\s*(\d+)/);
  if (!ratio || !+ratio[2] || +ratio[1] > +ratio[2]) return '월드 대열 확인 대기';
  const rows = ['출정 ' + ratio[1] + ' / ' + ratio[2] + '  ·  여유 ' + (ratio[2] - ratio[1])];
  const seen = new Set();
  for (const cell of ui.cells || []) {
    if (!cell?.node?.activeInHierarchy || !cell._marchId || seen.has(cell._marchId) || seen.size >= +ratio[1]) continue;
    seen.add(cell._marchId);
    let info;
    try { info = cell.getMarchInfo?.(cell._marchId); } catch {}
    const words = sceneNodes({}, cell.node).flatMap(labels);
    const action = marchActivity(info,now) || [...words, info?.state, info?.status, info?.type, info?.marchType]
      .find(v => typeof v === 'string' && /귀환|복귀|채집|사냥|집결|지원|주둔|공격|정찰|행군|방어|gather|hunt|return|rally|attack/i.test(v));
    const known = dispatches.find(d => d.marchId === String(cell._marchId) && d.status === 'DISPATCH_CONFIRMED');
    const coords = [info?.target_tx, info?.target_ty].every(Number.isInteger)
      ? '  (' + info.target_tx + ', ' + info.target_ty + ')' : '';
    rows.push('대열 ' + seen.size + ' · ' + (action || (known ? known.name + ' 채집 출정' : '임무 미확인')) + coords);
  }
  if (seen.size < +ratio[1]) rows.push('상세 미확인 ' + (+ratio[1] - seen.size) + '개 대열');
  return rows.join('\n');
}

export function createMonitor(env, tasks) {
  let events = '조사 대기', claims = '조사 대기';
  let snapshot = null;
  let donation, lastMarch, account, lastUid;
  let cityOffset = 0, offsets = [];
  async function survey(signal, report, worldOnly=false) {
    signal.throwIfAborted();
    let nav = env.TOPWAR_NAV;
    for (let i=0; !nav?.goto && i<20; i++) {
      report('월드 이동 기능 준비 중');
      await new Promise(resolve=>setTimeout(resolve,250));
      signal.throwIfAborted();
      nav=env.TOPWAR_NAV;
    }
    if (!nav?.goto) throw Error('월드 이동 기능을 찾지 못했습니다');
    account = null;
    lastMarch = snapshot = null;
    events = claims = '조사 대기';
    report(worldOnly?'지도 확인 준비 · 월드 이동':'월드 이동 · 출정 대열 확인 중');
    if (nav.detect?.()?.state !== 'WORLD') {
      const moved = await nav.goto('WORLD', {timeout:15000});
      signal.throwIfAborted();
      if (!moved?.ok) throw Error('월드 이동 실패');
    }
    if(worldOnly){events=claims='자동 조사 제외';read(true);return;}
    for (let i=0; i<10; i++) {
      signal.throwIfAborted();
      read(true);
      if (lastMarch && snapshot?.missing === 0) break;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    signal.throwIfAborted();
    report('일반 이벤트 · 미수령 아이템 확인 중');
    await inspectEvents(env,signal,report,(list,items)=>{ events=list; claims=items; });
    signal.throwIfAborted();
    report('내 프로필 조사 중');
    const before = env.TOPWAR_SURVEY_CONTROL;
    const inspection = inspectProfile(env, nav, signal);
    const control = env.TOPWAR_SURVEY_CONTROL;
    const cancel = () => { if (control && control !== before) control.cancelled = true; };
    signal.addEventListener('abort', cancel, {once:true});
    let result;
    try { result = await inspection; }
    finally { signal.removeEventListener('abort', cancel); }
    signal.throwIfAborted();
    if (!result?.account) throw Error(result?.reason || '프로필 확인 불가');
    const closed = await nav.closeOwnProfile();
    signal.throwIfAborted();
    if (!closed?.ok) throw Error('프로필 닫기 실패');
    const a = result.account;
    if (!a.uid) throw Error('UID 미확인');
    if (lastUid && lastUid !== a.uid) {
      donation = null;
      offsets = tasks.map(t => t.state().count);
      cityOffset = received.size;
    }
    lastUid = a.uid;
    account = [a.nickname || '이름 미확인', 'S' + (a.server ?? '?'), 'UID ' + a.uid].join(' · ') +
      '\nLv. ' + (a.level ?? '?') + ' · VIP ' + (a.vip ?? '?') + ' · 전투력 ' + (a.power?.toLocaleString() ?? '미확인');
    if (!lastMarch) throw Error('출정 대열 미확인');
  }
  const providers = new Map();
  function read(capture = false) {
    const time = new Date().toLocaleTimeString('ko-KR', {hour12:false});
    let march = '월드 대열 확인 대기';
    try {
      const nodes = sceneNodes(env);
      const donations = new Set();
      let ui;
      for (const node of nodes) {
        for (const c of node._components || []) if (c?.myMarchLabel) ui = c;
        for (const line of labels(node)) {
          if (line.length <= 90 && /기부|기증|donation/i.test(line) &&
              /\d+\s*\/\s*\d+|\d+\s*회|기부\s*완료|donation complete/i.test(line) &&
              !/보상|목표|랭킹|순위|연맹 전체|reward|ranking/i.test(line)) donations.add(line);
        }
      }
      if (donations.size) donation = [...donations].join('\n') + '\n마지막 확인 ' + time;
      if (capture) snapshot = captureMarch(env,ui) ?? snapshot;
      march = readMarch(ui, env.TOPWAR_GATHER_FACILITY?.state()?.results);
      if (march.startsWith('출정')) lastMarch = march + '\n마지막 확인 ' + time;
    } catch { march = '대열 조회 실패'; }
    const rows = new Map([
      ['현재 계정', account || '프로필 미확인'],
      ['부대 현황', march.startsWith('출정') ? march : [march,lastMarch].filter(Boolean).join('\n')],
      ['일반 이벤트 · 화면 기준', events],
      ['미수령 아이템 · 수령 버튼 기준', claims],
      ['보상 수령 현황 · 이번 접속', ['도시 보상  ' + (received.size - cityOffset) + '건', ...tasks.map((t,i) => {
        const s = t.state();
        return t.name + '  ' + (s.count - (offsets[i] || 0)) + '건 · 확인 중 ' + s.waiting + ' · 미확인 ' + s.unconfirmed;
      })].join('\n')],
      ['기부 현황 · 화면 기록', donation || '기부 횟수가 표시된 화면 확인 대기']
    ]);
    for (const [name, provider] of providers) {
      try { rows.set(name, String(provider() ?? '확인 대기')); }
      catch { rows.set(name, '조회 실패'); }
    }
    return {time, rows};
  }
  return {read, survey, marchSnapshot:()=>structuredClone(snapshot), register(name, provider) {
    providers.set(name, provider);
    return () => providers.delete(name);
  }};
}
