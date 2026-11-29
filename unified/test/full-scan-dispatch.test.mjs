import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { fullScanCompleted, runFullScanDispatch, orderFullScanServers } from "../src/features/full-scan/index.js";
import { runQuickRewardDispatch } from "../src/features/quick-reward/runner.js";
import { createDispatchClient } from "../src/features/quick-reward/client.js";

const completedRow = { ok: true, mapScan: { totalMoves: 100, failCount: 0 }, errorCount: 0,
  githubUpload: { ok: true }, rewardUpload: { ok: true }, fortCacheUpload: { ok: true } };
const assigned = ids => ({ status: "ASSIGNED", cycle: 1, leaseToken: "full-lease", serverIds: ids,
  expiresAt: new Date(Date.now() + 600000).toISOString(), heartbeatIntervalMillis: 30000 });
const fakeGuard = () => ({ error: () => null, stop: async () => {} });

test("풀스캔 번호순·인기순·랜덤순은 배정된 전체 서버를 보존한다", () => {
  const ids = [9999, 3223, 1];
  assert.deepEqual(orderFullScanServers(ids, "sequential"), [1, 3223, 9999]);
  assert.deepEqual(orderFullScanServers(ids, "popular", [3223]), [3223, 1, 9999]);
  assert.deepEqual(orderFullScanServers(ids, "random").sort((a, b) => a - b), [1, 3223, 9999]);
  assert.deepEqual(ids, [9999, 3223, 1]);
});

test("풀스캔은 전용 API로 요청하고 빠른보상 API를 호출하지 않는다", async () => {
  let url;
  const client = createDispatchClient({ baseUrl: "https://example.test", scannerId: "map", key: "test" }, {
    namespace: "full-scan", label: "풀스캔", fetchImpl: async value => {
      url = value;
      return { ok: true, json: async () => assigned([1]) };
    }
  });
  await client.request("work", { workerId: "worker" });
  assert.equal(url, "https://example.test/api/v1/full-scan/work");
});

test("지도·동맹 조사와 세 업로드가 정상인 서버만 완료로 판정한다", () => {
  assert.equal(fullScanCompleted(completedRow), true);
  assert.equal(fullScanCompleted({ ...completedRow, errorCount: 1 }), false);
  assert.equal(fullScanCompleted({ ...completedRow, mapScan: { totalMoves: 100, failCount: 1 } }), false);
  assert.equal(fullScanCompleted({ ...completedRow, fortCacheUpload: { ok: false, queued: true } }), false);
  assert.equal(fullScanCompleted({ ...completedRow, githubUpload: { ok: true, queued: true } }), false);
  assert.equal(fullScanCompleted({ ...completedRow, stopped: true }), false);
  assert.equal(fullScanCompleted({ ok: true }), false);
});

function fixture({ rows = {}, manualStop = false } = {}) {
  const state = { watch133: { running: false, quickRewardOnly: false, custom: "preserve" },
    ui: { serverSurvey: {}, serverSurveyBatch: {} }, fullScan: {} };
  const beforeWatch = structuredClone(state.watch133);
  const calls = [], scanned = [], notices = [];
  const lease = assigned([1, 3223, 9999]);
  let workCount = 0, stopCalls = 0;
  const topwar = { mapCtrl: () => ({}), requestStopServerSurvey() { stopCalls++; state.fullScan.stopRequested = true; } };
  const client = { async request(operation, body) {
    calls.push({ operation, body: structuredClone(body) });
    assert.equal(state.watch133.running, false);
    if (operation === "release") return { status: "RELEASED" };
    if (workCount++ === 0) return lease;
    assert.equal(state.ui.serverSurveyBatch.running, true);
    return manualStop ? { ...lease, serverIds: [3223, 9999] } : { status: "COMPLETE", cycle: 1 };
  } };
  const options = { client, state, topwar, requestedCount: 3, notify: detail => notices.push(detail),
    engine: options => runQuickRewardDispatch({ ...options, guardFactory: fakeGuard, betweenServerDelay: 0 }),
    scanServer: async id => {
      scanned.push(id);
      assert.equal(state.ui.serverSurveyBatch.mode, "full");
      assert.equal(state.fullScan.running, true);
      // 기존 단일 서버 함수가 배치/풀스캔 running을 해제하는 동작을 모사한다.
      state.ui.serverSurveyBatch = { running: false };
      state.fullScan.running = false;
      if (manualStop) state.fullScan.stopRequested = true;
      return rows[id] || completedRow;
    }
  };
  return { state, beforeWatch, calls, scanned, notices, options, stopCalls: () => stopCalls };
}

test("BE가 준 전체 서버를 로컬 시즌 필터 없이 조사하고 빠른보상 상태를 보존한다", async () => {
  const f = fixture();
  const result = await runFullScanDispatch(f.options);
  assert.equal(result.ok, true);
  assert.equal(result.stopped, false);
  assert.deepEqual(f.scanned, [1, 3223, 9999]);
  assert.deepEqual(f.calls[1].body.completedServerIds, f.scanned);
  assert.deepEqual(f.state.watch133, f.beforeWatch);
  assert.equal(f.state.fullScan.running, false);
  assert.equal(f.state.ui.serverSurveyBatch.running, false);
  assert.ok(f.notices.some(n => n.currentServerId === 9999));
});

test("풀스캔 업로드 실패는 완료 목록에 넣지 않는다", async () => {
  const f = fixture({ rows: { 3223: { ...completedRow, rewardUpload: { ok: false } } } });
  await runFullScanDispatch(f.options);
  assert.deepEqual(f.calls[1].body.completedServerIds, [1, 9999]);
  assert.deepEqual(f.calls[1].body.failedServerIds, [3223]);
});

test("풀스캔 중지는 끝낸 서버만 보고하고 나머지 예약을 반납한다", async () => {
  const f = fixture({ manualStop: true });
  const result = await runFullScanDispatch(f.options);
  assert.equal(result.stopped, true);
  assert.deepEqual(f.scanned, [1]);
  assert.deepEqual(f.calls.map(c => c.operation), ["work", "work", "release"]);
  assert.deepEqual(f.calls[1].body.completedServerIds, [1]);
  assert.deepEqual(f.state.watch133, f.beforeWatch);
});

test("풀스캔 예약 상실은 실제 지도 조사를 중지시킨다", async () => {
  const f = fixture();
  let guardError, lose;
  f.options.engine = options => runQuickRewardDispatch({ ...options, guardFactory: ({ onLost }) => {
    lose = () => { guardError = new Error("lease lost"); onLost(guardError); };
    return { error: () => guardError, stop: async () => {} };
  } });
  f.options.scanServer = async id => { f.scanned.push(id); lose(); return completedRow; };
  const result = await runFullScanDispatch(f.options);
  assert.equal(result.ok, false);
  assert.equal(f.stopCalls(), 1);
  assert.deepEqual(f.scanned, [1]);
  assert.deepEqual(f.calls.map(c => c.operation), ["work", "release"]);
  assert.deepEqual(f.state.watch133, f.beforeWatch);
});

test("다른 조사 진행 중이면 풀스캔 분배를 시작하지 않는다", async () => {
  const f = fixture();
  f.state.watch133.running = true;
  await assert.rejects(runFullScanDispatch(f.options), /진행 중인 조사/);
  assert.equal(f.calls.length, 0);
});

const core = await readFile(new URL("../../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js", import.meta.url), "utf8");
const oneServerSource = core.slice(core.indexOf("  async function runOneServer(serverId, options)"),
  core.indexOf("  // 올인원 풀스캔 버튼의 전용 진입점."));

function buttonFixture() {
  const calls = [], alerts = [], cleared = [];
  const state = { watch133: {}, connectionGuard: {}, ui: { serverSurvey: {}, serverSurveyBatch: {} } };
  const api = { runMultiServerSurvey: async options => { calls.push({ kind: "legacy", options }); return { ok: true }; } };
  const client = createDispatchClient({ baseUrl: "https://example.test", scannerId: "map", key: "test" }, {
    namespace: "full-scan", label: "풀스캔", fetchImpl: async (url, options) => {
      calls.push({ kind: "request", url, body: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ status: "COMPLETE", cycle: 1 }) };
    }
  });
  let pending;
  const browser = { TOPWAR: api, TOPWAR_RECOVERY: { begin() {}, ensureNavigation: async () => {},
    clear: reason => cleared.push(reason) }, TOPWAR_FULL_SCAN_DISPATCH: {
      run: options => {
        calls.push({ kind: "dispatcher", options });
        pending = client.request("work", { workerId: "button-worker", requestedCount: 3 });
        return pending;
      }
    } };
  const context = vm.createContext({ window: browser, TOPWAR: api, state, console,
    alert: text => alerts.push(text), saveGithubTokenFromUi() {}, render() {},
    requestStopServerSurvey() {}, explicitInputServerIds: () => [9876], lastServerListError: "",
    resolveMapSurveyServerIds: async () => { calls.push({ kind: "resolve-local" }); return [12, 34]; },
    getServerOrderMode: () => "sequential", runMultiServerSurvey: api.runMultiServerSurvey,
    runOneServer: async (serverId, options) => { calls.push({ kind: "scan", serverId, options }); return completedRow; }
  });
  const entrySource = core.slice(core.indexOf("  TOPWAR.runDispatchedFullScan = function"),
    core.indexOf("  TOPWAR.runMultiServerSurvey = async function runMultiServerSurveyClean"));
  vm.runInContext(entrySource, context);
  const buttonSource = core.slice(core.indexOf("    async function toggleSurveyMode(mode, event)"),
    core.indexOf('    surveyButton.addEventListener("click", event => void toggleSurveyMode("map", event));'));
  const toggle = vm.runInContext(`(${buttonSource.trim()})`, context);
  return { calls, alerts, cleared, browser, api, toggle, pending: () => pending };
}

test("올인원 풀스캔 버튼이 로컬 필터와 기존 반복 함수를 건너뛰고 새 work API를 호출한다", async () => {
  const f = buttonFixture();
  await f.toggle("full");
  await f.pending();
  assert.deepEqual(f.calls.map(call => call.kind), ["dispatcher", "request"]);
  assert.equal(f.calls[1].url, "https://example.test/api/v1/full-scan/work");
  assert.deepEqual(f.calls[1].body, { workerId: "button-worker", requestedCount: 3 });
  const dispatch = f.calls[0].options;
  assert.equal(dispatch.options.surveyMode, "full");
  assert.equal(dispatch.options.recoveryMode, "mapReward");
  await dispatch.scanServer(9999);
  const scan = f.calls.at(-1);
  assert.equal(scan.serverId, 9999);
  assert.equal(scan.options.dispatchedFullScan, true);
  assert.equal(scan.options.collectAllianceMembers, true);
  assert.equal(scan.options.githubUpload, true);
});

test("풀스캔 분배 모듈이 없으면 기존 조사로 넘어가지 않는다", async () => {
  const f = buttonFixture();
  delete f.browser.TOPWAR_FULL_SCAN_DISPATCH;
  await f.toggle("full");
  assert.deepEqual(f.calls, []);
  assert.match(f.alerts[0], /공동 분배 기능이 준비되지/);
  assert.ok(f.cleared.includes("full-dispatch-not-ready"));
});

test("풀스캔 전용 진입점이 없으면 기존 조사 함수를 대신 호출하지 않는다", async () => {
  const f = buttonFixture();
  delete f.api.runDispatchedFullScan;
  await f.toggle("full");
  assert.deepEqual(f.calls, []);
  assert.match(f.alerts[0], /풀스캔 실행 함수/);
});

test("지도스캔 버튼은 기존 목록과 기존 실행 함수를 사용한다", async () => {
  const f = buttonFixture();
  await f.toggle("map");
  assert.deepEqual(f.calls.map(call => call.kind), ["resolve-local", "legacy"]);
  assert.deepEqual(f.calls[1].options.serverIds, [12, 34]);
  assert.equal(f.calls[1].options.surveyMode, "map");
  assert.equal(f.calls[1].options.collectAllianceMembers, false);
});

test("풀스캔 버튼 전용 경로도 종료 시 기존 업로드 대기열을 정리한다", async () => {
  const f = buttonFixture();
  let flushed = 0;
  f.browser.TOPWAR_DATAHUB = { async flushQueued(limit) {
    assert.equal(limit, 100);
    flushed++;
    return { ok: true, sent: 1 };
  } };
  const result = await f.api.runDispatchedFullScan({ flushCompactHistoryAfterEachCycle: true });
  assert.equal(flushed, 1);
  assert.equal(result.compactHistoryFlush.ok, true);
});

test("전체 서버 이동 중에는 실행 표시를 유지하고 중지 요청 후 스캔을 재시작하지 않는다", async () => {
  let started = false;
  const state = { fullScan: {}, ui: { serverSurvey: {}, serverSurveyBatch: { running: true } } };
  const context = vm.createContext({ state, console, shouldStop: () => !!state.fullScan.stopRequested,
    TOPWAR: { range: () => ({ k: 9999 }), moveMapToStableUnified: async () => {
      assert.equal(state.ui.serverSurvey.running, true);
      assert.equal(state.ui.serverSurvey.mode, "full");
      state.fullScan.stopRequested = true;
      return { ok: true };
    } }, originalRunMultiServerSurvey: async () => { started = true; }, slimSurveyResult: () => ({}) });
  const scan = vm.runInContext(`(${oneServerSource.trim()})`, context);
  const result = await scan(9999, { dispatchedFullScan: true });
  assert.equal(result.stopped, true);
  assert.equal(started, false);
});
