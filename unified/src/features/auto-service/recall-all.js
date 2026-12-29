export function createRecallAll(env, nodes, blocked) {
  let run = null, message = '', total = 0, returned = 0, sent = 0;
  const now = () => env.Date.now();
  function finish(reason) {
    if (!run) return;
    env.clearInterval(run.timer);
    run = null;
    message = reason;
  }
  const isEvent = x => x?.isEventMarch===true || x?.isActivityMarch===true ||
    /(?:event|activity|special)march|march(?:event|activity)/i.test([x?.node?.name,env.cc?.js?.getClassName?.(x)].join(' '));
  let detail='';
  function read() {
    const panels=nodes(env).flatMap(n=>n._components||[]).filter(c=>
      c?.myMarchLabel && Array.isArray(c.cells) &&
      env.cc?.js?.getClassName?.(c)==='NWorldMapUIMyMarchComponent');
    detail='일반 행군 목록 '+panels.length+'개';
    if(panels.length!==1)return null;
    const ui=panels[0];
    const ratio=String(ui.myMarchLabel.string||'').replace(/<[^>]*>/g,'').match(/(\d+)\s*\/\s*(\d+)/);
    if(!ratio||!+ratio[2]||+ratio[1]>+ratio[2])return null;
    const used=+ratio[1],rows=new Map();
    if(!used)return rows;
    for(const cell of ui.cells){
      if(!cell?.node||cell.node.active===false||!cell._marchId||String(cell._marchId)==='0'||isEvent(cell))continue;
      let info;
      try{info=cell.getMarchInfo?.(cell._marchId);}catch{}
      if(info&&(info.isEventMarch===true||info.isActivityMarch===true))continue;
      rows.set(String(cell._marchId),cell);
    }
    detail='일반 행군 '+rows.size+'/'+used+'개 확인';
    if(rows.size!==used){
      const visible=new Map([...rows].filter(([,c])=>c.node.activeInHierarchy===true));
      if(visible.size===used && rows.size>used && [...rows.values()].some(c=>c.node.activeInHierarchy===false))return visible;
      return null;
    }
    return rows;
  }
  function tick(r) {
    if (r !== run) return;
    try {
      if (blocked()) return finish('다른 작업 감지 · 복귀 중지');
      if (now() >= r.end) return finish(r.ids ? '귀환 확인 시간 초과' : '일반 행군 확인 실패 · '+detail);
      if (r.moving) return;
      const scene = env.TOPWAR_NAV?.detect?.()?.state;
      if (scene && scene !== 'WORLD') { message = '월드 화면 대기'; return; }
      const rows = read();
      if (!rows) { message = detail+' · 갱신 대기'; return; }
      const key = JSON.stringify([...rows.keys()].sort());
      if (key !== r.key) { r.key = key; return; }
      if (!r.ids) {
        r.ids = [...rows.keys()];
        total = rows.size;
        if (!total) return finish('복귀할 일반 행군 없음');
        r.end = now() + 300000;
      }
      returned = r.ids.filter(id => !rows.has(id)).length;
      if (returned === total) return finish('일반 행군 귀환 완료');
      message = '귀환 확인 중';
      for (const id of r.ids) {
        const cell = rows.get(id);
        if (!cell || r.handled.has(id)) continue;
        let info;
        try { info = cell.getMarchInfo?.(cell._marchId); } catch { continue; }
        if (!info || info.isEventMarch===true || info.isActivityMarch===true || isEvent(cell) || String(cell._marchId) !== id) continue;
        const sec = now() / 1000;
        if ((info.returnStartTime > 0 && info.returnStartTime <= sec && info.returnArriveTime > sec)
            || /귀환|복귀|return/i.test(String(info.status || info.state || ''))) {
          r.handled.add(id);
          continue;
        }
        if (typeof cell.sendRecallMarchToServer !== 'function') continue;
        r.handled.add(id);
        try {
          const result = cell.sendRecallMarchToServer();
          if (result !== false) sent++;
          else r.failed++;
          result?.catch?.(() => { r.failed++; });
        } catch { r.failed++; }
        break;
      }
      if (r.failed) message = '요청 오류 ' + r.failed + '건 · 귀환 확인 중';
      else if (r.ids.some(id => rows.has(id) && !r.handled.has(id))) message = '복귀 요청 진행 중';
    } catch (error) { finish('복귀 확인 실패 · ' + error.message); }
  }
  async function start() {
    if (run) return;
    total = returned = sent = 0;
    if (blocked()) { message = '다른 자동화를 먼저 중지하세요'; return; }
    const r = run = { handled:new Set(), failed:0, end:now()+20000, moving:true };
    message = '일반 행군 확인 중';
    r.timer = env.setInterval(() => tick(r), 600);
    try {
      const nav = env.TOPWAR_NAV;
      if (nav?.detect?.()?.state !== 'WORLD' && nav?.goto) {
        const result = await nav.goto('WORLD', {timeout:15000});
        if (run !== r) return;
        if (!result?.ok) return finish('월드 이동 실패');
      }
      r.moving = false;
      tick(r);
    } catch (error) { if (run === r) finish('월드 이동 실패 · ' + error.message); }
  }
  return { start, stop:() => finish('중지 · 이미 요청한 복귀는 유지'),
    state:() => ({running:!!run, total, sent, returned, message:message +
      (total ? ' · 요청 ' + sent + ' · 귀환 ' + returned + '/' + total + ' · 미확인 ' + (total-returned) : '')}) };
}
