import { sceneNodes } from '../gather-facility/runtime.js';

const received = new Set();
export function recordCityReward(key) { received.add(key); }

function labels(node) {
  return (node._components || []).flatMap(c => typeof c?.string === 'string'
    ? [c.string.replace(/<[^>]*>/g, '').trim()] : []);
}

export function readMarch(ui, dispatches = []) {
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
    const action = [...words, info?.state, info?.status, info?.type, info?.marchType]
      .find(v => typeof v === 'string' && /귀환|복귀|채집|사냥|집결|지원|주둔|공격|정찰|행군|방어|gather|hunt|return|rally|attack/i.test(v));
    const known = dispatches.find(d => d.marchId === String(cell._marchId) && d.status === 'DISPATCH_CONFIRMED');
    const coords = [info?.target_tx, info?.target_ty].every(Number.isInteger)
      ? '  (' + info.target_tx + ', ' + info.target_ty + ')' : '';
    rows.push('• ' + (action || (known ? known.name + ' 채집 출정' : '임무 미확인')) + coords);
  }
  if (seen.size < +ratio[1]) rows.push('상세 미확인 ' + (+ratio[1] - seen.size) + '개 대열');
  return rows.join('\n');
}

export function createMonitor(env, tasks) {
  let donation, lastMarch;
  const providers = new Map();
  function read() {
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
      march = readMarch(ui, env.TOPWAR_GATHER_FACILITY?.state()?.results);
      if (march.startsWith('출정')) lastMarch = march + '\n마지막 확인 ' + time;
    } catch { march = '대열 조회 실패'; }
    const rows = new Map([
      ['부대 현황', march.startsWith('출정') ? march : [march,lastMarch].filter(Boolean).join('\n')],
      ['보상 수령 현황 · 이번 접속', ['도시 보상  ' + received.size + '건', ...tasks.map(t => {
        const s = t.state();
        return t.name + '  ' + s.count + '건 · 확인 중 ' + s.waiting + ' · 미확인 ' + s.unconfirmed;
      })].join('\n')],
      ['기부 현황 · 화면 기록', donation || '기부 횟수가 표시된 화면 확인 대기']
    ]);
    for (const [name, provider] of providers) {
      try { rows.set(name, String(provider() ?? '확인 대기')); }
      catch { rows.set(name, '조회 실패'); }
    }
    return {time, rows};
  }
  return {read, register(name, provider) {
    providers.set(name, provider);
    return () => providers.delete(name);
  }};
}
