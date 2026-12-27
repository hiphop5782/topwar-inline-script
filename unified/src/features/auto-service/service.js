export function createService(tasks, busy, clock = globalThis) {
  let timer = null, current, index, due, started, baseline, selected;
  let message = '대기', results = {};
  function stop(reason = '직접 중지') {
    if (timer !== null) clock.clearInterval(timer);
    timer = null;
    const task = current;
    current = null;
    message = reason;
    if (task?.state().enabled) task.off(reason);
  }
  function tick() {
    if (timer === null) return;
    try {
      const now = clock.Date.now();
      if (busy() || tasks.some(t => t !== current && t.state().enabled)) {
        if (current) stop('다른 작업 감지');
        else message = '다른 작업 종료 대기';
        return;
      }
      if (!current) {
        if (now < due) { message = '다음 점검 대기'; return; }
        current = selected[index];
        baseline = current.state();
        started = now;
        current.on();
      }
      const s = current.state();
      message = current.name + ' · ' + s.message;
      const result = results[current.name] = {
        confirmed: s.count - baseline.count, unconfirmed: s.unconfirmed - baseline.unconfirmed,
        status: s.message
      };
      if (!s.enabled || result.unconfirmed) return stop(message);
      if (now - started >= 120000) return stop(message + ' · 시간 초과');
      if (!s.idle || s.waiting) return;
      result.status = '점검 완료';
      current.off(result.status);
      current = null;
      index = (index + 1) % selected.length;
      due = now + (index ? 500 : 30000);
      message = index ? '다음 작업 준비' : '점검 완료';
    } catch (error) { stop('오류 · ' + error.message); }
  }
  return {
    start(names) {
      if (timer !== null) return;
      selected = tasks.filter(t => names.includes(t.name));
      if (!selected.length) { message = '작업을 선택하세요'; return; }
      results = {};
      index = due = 0;
      timer = clock.setInterval(tick, 250);
      tick();
    },
    stop,
    state: () => ({ enabled: timer !== null, active: current?.name, message, results: structuredClone(results) })
  };
}
