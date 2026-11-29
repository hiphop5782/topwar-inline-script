import { newWorkerId } from "./client.js";

export function successfullyScanned(result) {
  if (result?.ok !== true || result.completed !== true || result.stopped || Number(result.failCount || 0) > 0) return false;
  // 유효한 활성 길드 캐시가 0개인 서버는 기존 스캐너의 정상 완료다.
  if (result.skipped === true && result.scanMode === "fort-fast-empty") return true;
  return result.rewardUpload?.ok === true && result.rewardUpload?.queued !== true;
}

export function startLeaseGuard({ client, lease, workerId, onLost, now = Date.now,
  setTimer = setInterval, clearTimer = clearInterval, label = "빠른보상" }) {
  let stopped = false, lost = null, pending = null;
  let nextHeartbeat = now() + Math.max(100, Number(lease.heartbeatIntervalMillis) || 30000);
  let expiry = Date.parse(lease.expiresAt);
  const lose = error => {
    if (lost) return;
    lost = error;
    onLost(error);
  };
  const tick = () => {
    if (stopped || lost) return;
    if (!Number.isFinite(expiry) || now() >= expiry - 1500) {
      lose(new Error(`${label} 예약 유지 시간을 초과하여 조사를 중지했습니다.`));
      return;
    }
    if (pending || now() < nextHeartbeat) return;
    nextHeartbeat = now() + Math.max(100, Number(lease.heartbeatIntervalMillis) || 30000);
    pending = client.request("heartbeat", { workerId, cycle: lease.cycle, leaseToken: lease.leaseToken })
      .then(response => {
        if (response.status !== "RENEWED" || response.leaseToken !== lease.leaseToken || response.cycle !== lease.cycle)
          throw new Error(`${label} 예약 연장 응답이 올바르지 않습니다.`);
        expiry = Date.parse(response.expiresAt);
        lease.expiresAt = response.expiresAt;
      })
      .catch(error => {
        if (error.status === 409 || error.status === 401 || error.status === 403) lose(error);
        // 일시적인 통신 장애는 현재 예약 시간 내에서만 허용한다.
      })
      .finally(() => { pending = null; });
  };
  const timer = setTimer(tick, 200);
  tick();
  return {
    error: () => lost,
    async stop() {
      stopped = true;
      clearTimer(timer);
      if (pending) await pending;
    }
  };
}

export async function runQuickRewardDispatch({ client, state, topwar, scanServer, requestedCount,
  order = ids => ids, notify = () => {}, workerId = newWorkerId(), now = Date.now,
  delay = ms => new Promise(resolve => setTimeout(resolve, ms)), guardFactory = startLeaseGuard,
  recovery = globalThis.window?.TOPWAR_RECOVERY, betweenServerDelay = 1000, label = "빠른보상",
  recoveryMode = "reward", classify = successfullyScanned, isExternalStop = () => false,
  stopScan = () => {}, cleanup = () => topwar.clearCollected?.({ keepWatch: true }) }) {
  const watch = state.watch133;
  if (watch.running || watch.stopping || state.ui?.serverSurvey?.running || state.ui?.serverSurveyBatch?.running)
    throw new Error("진행 중인 조사를 먼저 중지하세요.");
  if (!topwar.mapCtrl?.()) throw new Error(`월드맵 화면에서 ${label}을 시작하세요.`);
  const runId = Number(watch.runId || 0) + 1;
  Object.assign(watch, {
    runId, running: true, stopping: false, paused: false, quickRewardOnly: true,
    operation: "quickReward", lastUnifiedError: null,
    multiServer: { running: true, mode: "quickReward", distributed: true, cycle: 0, totalServers: 0, serverIndex: 0 }
  });
  let lease = null, guard = null, fatal = null, completed = [], failed = [], completedCount = 0;
  let cycle = 0, exchanged = false;
  let batchIds = [], batchCompleted = [], batchFailed = [], currentServerId = null;
  const progress = () => ({ serverIds: [...batchIds], completedServerIds: [...batchCompleted],
    failedServerIds: [...batchFailed], currentServerId });
  const running = () => watch.runId === runId && watch.running && !state.connectionGuard?.disconnected && !isExternalStop();
  const publish = (phase, message) => {
    watch.dispatch = { running: true, phase, cycle, completedCount, message, ...progress() };
    notify({ ...watch.dispatch });
    if (phase !== "scanning") watch.current = { phase, serverId: null, moveIndex: 0, totalMoves: 0 };
  };
  const wait = async milliseconds => {
    const end = now() + milliseconds;
    while (running() && now() < end) await delay(Math.min(200, end - now()));
  };
  const workBody = () => ({
    workerId, requestedCount,
    ...(lease ? { cycle: lease.cycle, leaseToken: lease.leaseToken, completedServerIds: [...completed], failedServerIds: [...failed] } : {})
  });
  const stopGuard = async () => {
    const current = guard;
    if (!current) return;
    await current.stop();
    if (current.error()) throw current.error();
    guard = null;
  };
  try {
    while (running()) {
      await stopGuard();
      publish("dispatch", `${label} 서버를 배정받는 중…`);
      const response = await client.request("work", workBody());
      exchanged = true;
      completed = [];
      failed = [];
      lease = null;
      cycle = Number(response.cycle);
      if (!Number.isSafeInteger(cycle) || cycle < 0) throw new Error("분배 API의 회차가 올바르지 않습니다.");
      if (response.status === "COMPLETE") {
        publish("complete", "전체 서버 조사 완료");
        break;
      }
      if (["WAITING", "WAITING_FOR_SERVER_LIST"].includes(response.status)) {
        publish("waiting", response.status === "WAITING_FOR_SERVER_LIST"
          ? "BE의 조사 대상 서버 목록을 기다리는 중…" : `${cycle}회차 · 다른 조사기의 완료를 기다리는 중…`);
        await wait(Math.min(60000, Math.max(1000, Number(response.retryAfterMillis) || 5000)));
        continue;
      }
      if (response.status !== "ASSIGNED" || typeof response.leaseToken !== "string" || !response.leaseToken)
        throw new Error(`${label} 배정 응답이 올바르지 않습니다.`);
      lease = response;
      const rawIds = response.serverIds;
      if (!Array.isArray(rawIds) || !rawIds.length || rawIds.length > 500
        || rawIds.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(rawIds).size !== rawIds.length)
        throw new Error(`${label} 배정 서버 목록이 올바르지 않습니다.`);
      // 응답을 잃어 재시도한 이전 배정이 이미 만료되었다면 스캔하지 않는다.
      if (!Number.isFinite(Date.parse(response.expiresAt)) || Date.parse(response.expiresAt) <= now() + 1500)
        throw new Error(`수신한 ${label} 예약이 만료되었습니다. 다시 시작하세요.`);
      if (!running()) break;
      const ids = order([...rawIds]);
      if (!Array.isArray(ids) || ids.length !== rawIds.length || new Set(ids).size !== ids.length
          || ids.some(id => !rawIds.includes(id))) throw new Error("배정받은 서버 목록 밖의 조사는 허용되지 않습니다.");
      watch.multiServer = { running: true, mode: "quickReward", distributed: true,
        cycle, totalServers: ids.length, serverIndex: 0, serverIds: [...ids], serverId: null };
      batchIds = [...ids];
      batchCompleted = [];
      batchFailed = [];
      guard = guardFactory({ client, lease, workerId, now, label, onLost(error) {
        fatal = error;
        watch.lastUnifiedError = error.message;
        watch.running = false;
        watch.stopping = true;
        stopScan(error);
      } });
      for (let index = 0; index < ids.length && running(); index++) {
        if (guard.error()) throw guard.error();
        const serverId = ids[index];
        currentServerId = serverId;
        watch.multiServer.serverIndex = index + 1;
        watch.multiServer.serverId = serverId;
        recovery?.updateServer?.(serverId, recoveryMode);
        publish("scanning", `${cycle}회차 · 배정 ${ids.length}개 중 ${index + 1}번째 · 서버 ${serverId}`);
        const result = await scanServer(serverId, { cycle, serverIndex: index + 1, totalServers: ids.length });
        if (guard.error()) throw guard.error();
        if (classify(result)) { completed.push(serverId); completedCount++; }
        else if (!result?.stopped) failed.push(serverId);
        batchCompleted = [...completed];
        batchFailed = [...failed];
        currentServerId = null;
        publish("scanned", `서버 ${serverId} · ${result?.stopped ? "조사 중지" : completed.includes(serverId) ? "완료" : "실패·재시도 예정"}`);
        if (result?.stopped) { watch.running = false; break; }
        if (index + 1 < ids.length) await wait(betweenServerDelay);
      }
    }
  } catch (error) {
    fatal = error;
    watch.lastUnifiedError = error.message || String(error);
  } finally {
    // 연장 요청이 끝난 뒤 완료 보고/반납을 직렬 처리한다.
    try { await stopGuard(); } catch (error) { fatal ||= error; }
    if (lease && !fatal) {
      try {
        if (completed.length || failed.length) {
          const final = await client.request("work", workBody(), { attempts: 1 });
          lease = final.status === "ASSIGNED" ? final : null;
        }
      } catch (error) { fatal ||= error; }
    }
    if (lease) {
      try {
        await client.request("release", { workerId, cycle: lease.cycle, leaseToken: lease.leaseToken }, { attempts: 1 });
      } catch (error) {
        if (error.status !== 409) console.warn("[TopWar QuickReward] 예약 반납 실패. BE에서 만료 후 회수합니다.", error.message);
      }
    }
    if (watch.runId === runId) {
      Object.assign(watch, { running: false, stopping: false, operation: null, quickRewardOnly: false,
        quickRewardMap: null, quickRewardServerId: null, quickReward901Count: 0,
        quickRewardBaseSeen: 0, quickRewardLast901At: null });
      if (watch.multiServer) watch.multiServer.running = false;
      if (fatal) watch.lastUnifiedError = fatal.message || String(fatal);
      try { cleanup(); } catch {}
      currentServerId = null;
      watch.dispatch = { running: false, phase: fatal ? "error" : "stopped", cycle, completedCount, ...progress(),
        message: fatal ? `${label} 실패: ${fatal.message}` : `${completedCount}개 서버 처리 완료 · 조사 종료` };
      notify({ ...watch.dispatch });
      watch.current = { phase: "stopped", serverId: null };
    }
  }
  return { ok: !fatal, stopped: true, cycle, completedCount, distributed: true,
    reason: fatal?.message || null, connected: exchanged };
}
