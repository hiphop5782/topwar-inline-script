export function createService(tasks, busy, clock = globalThis, survey) {
  let controller, pending, ready, once;
  let timer = null, current, index, due, started, baseline, selected;
  let message = '대기', results = {};
  const retryAt = new Map();
  let generation=0, waitingSince=null, runError=null;
  function stop(reason = '직접 중지') {
    if (timer !== null) clock.clearInterval(timer);
    timer = null;
    generation++; pending=null; controller?.abort();
    const task = current;
    current = null;
    message = reason;
    if (task?.state().enabled) task.off(reason);
  }
  function advance(now, status, failed=false, uncertain=false) {
    const task=current;
    generation++;
    current=null;
    runError=null;
    waitingSince=null;
    if(task){
      const result=results[task.name]??={confirmed:0,unconfirmed:0};
      if(failed){
        const hold=uncertain&&task.holdOnUnconfirmed;
        retryAt.set(task,hold?Infinity:now+300000);
        status += hold?' · 재실행 보류':' · 5분 뒤 재점검';
      }
      result.status=status;
      try { task.off(status); } catch(e) { result.status+=' · 중지 실패 '+e.message; }
    }
    index=(index+1)%selected.length;
    if(once&&!index)return stop(status);
    due=now+(index?750:30000);
    message=index?'다음 작업 준비':'점검 완료';
  }
  function tick() {
    if (timer === null) return;
    try {
      if (pending) return;
      const now = clock.Date.now();
      if (busy() || tasks.some(t => t !== current && t.state().enabled)) {
        if (current) advance(now,'다른 작업 감지',true,true);
        else message = '다른 작업 종료 대기';
        return;
      }
      if (!ready) {
        if(now<due)return;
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
          if (!signal.aborted) {message='계정 조사 실패 · '+error.message; if(once)stop(message);else due=clock.Date.now()+30000;}
        }).finally(() => { if(!signal.aborted)pending = null; });
        return;
      }
      if (!selected.length) {message='다음 점검 대기';return;}
      if (!current) {
        if (now < due) { message = '다음 점검 대기'; return; }
        let skipped=0;
        while((retryAt.get(selected[index])||0)>now||selected[index].needed?.()===false){
          waitingSince=null;
          index=(index+1)%selected.length;
          if(once&&!index)return stop('점검 완료');
          if(++skipped===selected.length||!index){due=now+30000;message='다음 점검 대기';return;}
        }
        if(selected[index].state().loading){
          waitingSince??=now;
          message='보상 목록 조회 종료 대기';
          if(now-waitingSince>=30000){
            const task=selected[index];
            retryAt.set(task,now+300000);
            results[task.name]={confirmed:0,unconfirmed:0,status:'목록 조회 지연 · 5분 뒤 재점검'};
            advance(now,'목록 조회 지연');
          }
          return;
        }
        waitingSince=null;
        current = selected[index];
        baseline = current.state();
        delete results[current.name];
        started = now;
        const id=++generation;
        Promise.resolve(current.on({sequential:true})).catch(e=>{
          if(id===generation)runError=e?.message||'실행 실패';
        });
      }
      const s = current.state();
      message = current.name + ' · ' + s.message;
      if(current.name==='지도먹기' && s.count>baseline.count+(results[current.name]?.confirmed||0))started=now;
      const result = results[current.name] = {
        confirmed: Math.max(0,(s.count||0)-(baseline.count||0)), unconfirmed: Math.max(0,(s.unconfirmed||0)-(baseline.unconfirmed||0)),
        status: s.message
      };
      if (runError || !s.enabled || result.unconfirmed || s.failed)
        return advance(now,runError||s.message||'실행 중단',true,!!result.unconfirmed);
      if (now-started >= (current.timeout??120000))return advance(now,message+' · 시간 초과',true,true);
      if (!s.idle || s.waiting) return;
      advance(now,s.message||'점검 완료');
    } catch (error) {
      if(current)advance(clock.Date.now(),'오류 · '+error.message,true,true);
      else stop('오류 · '+error.message);
    }
  }
  return {
    start(names = [], {runOnce = false} = {}) {
      if (timer !== null) return;
      once = runOnce;
      retryAt.clear();waitingSince=null;runError=null;
      selected = tasks.filter(t => names.includes(t.name));
      ready = !survey;
      controller = new AbortController();
      results = {};
      index = due = 0;
      timer = clock.setInterval(tick, 250);
      tick();
    },
    stop,
    state: () => ({ enabled: timer !== null, selected:timer===null?[]:selected.map(t=>t.name), canHelp:timer!==null&&ready&&!pending&&!current&&!busy()&&!tasks.some(t=>t.state().enabled), active: current?.name, message, results: structuredClone(results) })
  };
}
