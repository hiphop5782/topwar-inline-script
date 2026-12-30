export function createService(tasks, busy, clock = globalThis, survey) {
  let controller, pending, ready, once;
  let timer = null, current, index, due, started, baseline, selected;
  let message = '대기', results = {};
  function stop(reason = '직접 중지') {
    if (timer !== null) clock.clearInterval(timer);
    timer = null;
    controller?.abort();
    const task = current;
    current = null;
    message = reason;
    if (task?.state().enabled) task.off(reason);
  }
  function tick() {
    if (timer === null) return;
    try {
      if (pending) return;
      const now = clock.Date.now();
      if (busy() || tasks.some(t => t !== current && t.state().enabled)) {
        if (current) stop('다른 작업 감지');
        else message = '다른 작업 종료 대기';
        return;
      }
      if (!ready) {
        const { signal } = controller;
        message = '현재 계정 조사 중';
        pending = Promise.resolve().then(() => survey(signal, text => {
          if (!signal.aborted) message = text;
        })).then(() => {
          if (signal.aborted) return;
          ready = true;
          message = selected.length ? '계정 조사 완료 · 작업 준비' : '계정 조사 완료 · 상태 확인 중';
          due = clock.Date.now() + 1000;
        }).catch(error => {
          if (!signal.aborted) stop('계정 조사 실패 · ' + error.message);
        }).finally(() => { pending = null; });
        return;
      }
      if (!selected.length) {message='다음 점검 대기';return;}
      if (!current) {
        if (now < due) { message = '다음 점검 대기'; return; }
        let skipped=0;
        while(selected[index].needed?.()===false){
          index=(index+1)%selected.length;
          if(once&&!index)return stop('점검 완료');
          if(++skipped===selected.length||!index){due=now+30000;message='다음 점검 대기';return;}
        }
        if(selected[index].state().loading){message='보상 목록 조회 종료 대기';return;}
        current = selected[index];
        baseline = current.state();
        delete results[current.name];
        started = now;
        current.on({sequential:true});
      }
      const s = current.state();
      message = current.name + ' · ' + s.message;
      if(current.name==='지도먹기' && s.count>baseline.count+(results[current.name]?.confirmed||0))started=now;
      const result = results[current.name] = {
        confirmed: s.count - baseline.count, unconfirmed: s.unconfirmed - baseline.unconfirmed,
        status: s.message
      };
      if (!s.enabled || result.unconfirmed) return stop(message);
      if (now - started >= (current.timeout ?? 120000)) return stop(message + ' · 시간 초과');
      if (!s.idle || s.waiting) return;
      result.status = s.message || '점검 완료';
      current.off(result.status);
      current = null;
      index = (index + 1) % selected.length;
      if (once && index === 0) return stop(result.status);
      due = now + (index ? 500 : 30000);
      message = index ? '다음 작업 준비' : '점검 완료';
    } catch (error) { stop('오류 · ' + error.message); }
  }
  return {
    start(names = [], {runOnce = false} = {}) {
      if (timer !== null) return;
      once = runOnce;
      selected = tasks.filter(t => names.includes(t.name));
      ready = !survey;
      controller = new AbortController();
      results = {};
      index = due = 0;
      timer = clock.setInterval(tick, 250);
      tick();
    },
    stop,
    state: () => ({ enabled: timer !== null, selected:timer===null?[]:selected.map(t=>t.name), active: current?.name, message, results: structuredClone(results) })
  };
}
