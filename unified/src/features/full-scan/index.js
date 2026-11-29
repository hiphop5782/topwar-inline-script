import { createDispatchClient } from "../quick-reward/client.js";
import { runQuickRewardDispatch } from "../quick-reward/runner.js";
import { createQuickRewardServerList } from "../quick-reward/progress.js";

const KEY = "TOPWAR_FULL_SCAN_DISPATCH_SETTINGS_V1";
function read() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { saved = {}; }
  const count = Number(saved.batchSize);
  return { batchSize: Number.isInteger(count) && count >= 1 && count <= 500 ? count : 3 };
}

export function orderFullScanServers(ids, mode, popularIds = []) {
  const result = [...ids];
  if (mode === "random") {
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const ranks = new Map(popularIds.map((id, index) => [Number(id), index]));
  return result.sort((a, b) => mode === "popular"
    ? (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) || a - b : a - b);
}

export function fullScanCompleted(row) {
  return row?.ok === true && !row.stopped && Number(row.errorCount || 0) === 0
    && Number(row.mapScan?.totalMoves || 0) > 0 && Number(row.mapScan?.failCount || 0) === 0
    && [row.githubUpload, row.rewardUpload, row.fortCacheUpload].every(upload => upload?.ok === true && upload.queued !== true);
}

// 배정 엔진만 재사용한다. 실제 watch133(빠른보상/도둑찾기) 상태는 수정하지 않는다.
export async function runFullScanDispatch({ client, state, topwar, scanServer, requestedCount,
  order = ids => ids, notify = () => {}, engine = runQuickRewardDispatch, options = {} }) {
  if (state.watch133?.running || state.watch133?.stopping || state.fullScan?.running
      || state.ui?.serverSurvey?.running || state.ui?.serverSurveyBatch?.running)
    throw new Error("진행 중인 조사를 먼저 중지하세요.");
  state.ui ??= {};
  state.ui.serverSurvey ??= {};
  state.ui.serverSurveyBatch ??= {};
  state.fullScan ??= {};
  state.fullScan.stopRequested = false;
  state.ui.serverSurvey.stopping = false;
  state.ui.serverSurveyBatch.stopping = false;
  let last = {}, result;
  const stopped = () => !!(state.fullScan.stopRequested || state.ui.serverSurvey.stopping || state.ui.serverSurveyBatch.stopping);
  const publish = detail => {
    last = detail;
    const serverIds = detail.serverIds || [];
    const batch = state.ui.serverSurveyBatch;
    batch.running = !!detail.running;
    batch.mode = "full";
    batch.distributed = true;
    batch.dispatch = detail;
    batch.current = { phase: detail.phase, cycle: detail.cycle,
      index: detail.currentServerId == null ? 0 : serverIds.indexOf(detail.currentServerId) + 1,
      total: serverIds.length, serverId: detail.currentServerId, serverIds: [...serverIds] };
    state.fullScan.running = !!detail.running;
    state.fullScan.phase = detail.phase;
    notify(detail);
  };
  const dispatchState = { watch133: {}, ui: {} };
  Object.defineProperty(dispatchState, "connectionGuard", { get: () => state.connectionGuard });
  try {
    result = await engine({ client, state: dispatchState, topwar, requestedCount, order, notify: publish,
      label: "풀스캔", recoveryMode: "mapReward", classify: fullScanCompleted,
      isExternalStop: stopped, cleanup: () => {},
      stopScan: () => {
        state.fullScan.stopRequested = true;
        topwar.requestStopServerSurvey?.();
      },
      betweenServerDelay: Math.max(0, Number(options.betweenServerDelay ?? 2000)),
      scanServer: async (serverId, meta) => {
        try { return await scanServer(serverId, meta); }
        finally {
          // 기존 단일 서버 함수가 배치 상태를 초기화하므로 반납/대기 중 실행 상태를 복원한다.
          state.ui.serverSurvey.running = false;
          state.ui.serverSurveyBatch.running = true;
          state.ui.serverSurveyBatch.mode = "full";
          state.fullScan.running = true;
        }
      }
    });
    result = { ...result, stopped: stopped() || !!state.connectionGuard?.disconnected };
    return result;
  } finally {
    state.fullScan.running = false;
    state.fullScan.phase = "stopped";
    state.ui.serverSurvey.running = false;
    state.ui.serverSurvey.stopping = false;
    state.ui.serverSurveyBatch.running = false;
    state.ui.serverSurveyBatch.stopping = false;
    state.ui.serverSurveyBatch.mode = "full";
    state.ui.serverSurveyBatch.dispatch = { ...last, running: false, currentServerId: null };
    state.ui.serverSurveyBatch.result = result;
    notify(state.ui.serverSurveyBatch.dispatch);
  }
}

export function installFullScanDispatch() {
  if (window.TOPWAR_FULL_SCAN_DISPATCH) return;
  let busy = false, progress = {};
  const publish = detail => {
    progress = detail;
    window.dispatchEvent(new CustomEvent("topwar:full-scan-dispatch", { detail }));
  };
  window.TOPWAR_FULL_SCAN_DISPATCH = {
    enabled: () => true, busy: () => busy, progress: () => progress,
    async run({ state, topwar, scanServer, options = {} }) {
      if (busy) return { ok: true, alreadyRunning: true, distributed: true };
      if (window.REALPOWER?.getState?.()?.running) throw new Error("Top100조사를 먼저 중지하세요.");
      const client = createDispatchClient(window.TOPWAR_DATAHUB?.readSettings?.(), { namespace: "full-scan", label: "풀스캔" });
      busy = true;
      try {
        return await runFullScanDispatch({ client, state, topwar, scanServer,
          requestedCount: read().batchSize, notify: publish, options,
          order: ids => orderFullScanServers(ids, options.serverOrderMode, topwar.getCachedRemoteServerList?.()?.serverIds || []) });
      } finally { busy = false; }
    }
  };
}

export function createFullScanSettings() {
  const group = document.createElement("section");
  group.className = "tw-all-settings-group";
  const title = document.createElement("strong");
  title.textContent = "풀스캔 공동 조사";
  const countLabel = document.createElement("label");
  countLabel.style.cssText = "display:flex;gap:6px;align-items:center;margin-top:7px;font-size:11px";
  const count = document.createElement("input");
  count.type = "number"; count.min = "1"; count.max = "500";
  count.value = String(read().batchSize);
  count.style.cssText = "width:65px;background:#292929;color:#eee;border:1px solid #555;border-radius:4px;padding:4px";
  countLabel.append(document.createTextNode("한 번에 배정받을 서버 수"), count);
  const help = document.createElement("p");
  help.style.cssText = "font-size:10px;color:#999;line-height:1.5;margin:6px 0 0";
  help.textContent = "풀스캔은 BE의 전체 서버 목록을 나눠 조사합니다. 서버 입력·시즌·역할 필터는 적용하지 않습니다. 전체 완료 후 다음 회차를 시작합니다. BE 풀스캔 분배 API를 먼저 적용하세요.";
  const message = document.createElement("div");
  message.className = "tw-all-embedded-result";
  const save = () => {
    if (window.TOPWAR_FULL_SCAN_DISPATCH.busy()) return;
    const batchSize = Number(count.value);
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) {
      count.value = String(read().batchSize); message.textContent = "1~500 사이의 정수로 입력하세요."; return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ batchSize }));
      message.textContent = "풀스캔 설정 저장 완료";
    } catch { message.textContent = "설정을 저장하지 못했습니다."; }
  };
  count.addEventListener("change", save);
  window.addEventListener("topwar:full-scan-dispatch", event => {
    count.disabled = !!event.detail.running;
    message.textContent = event.detail.message || "";
  });
  group.append(title, countLabel, help, message);
  return group;
}

export const createFullScanServerList = () => createQuickRewardServerList({ label: "풀스캔",
  id: "tw-full-scan-server-list", eventName: "topwar:full-scan-dispatch",
  getProgress: () => window.TOPWAR_FULL_SCAN_DISPATCH?.progress?.() });
