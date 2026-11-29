import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { thiefProgressSnapshot } from "../src/features/thief/progress.js";

function stateFor(overrides = {}, current = {}) {
  return { watch133: { runId: 1, operation: "thief", running: true,
    thiefProgress: { mode: "thief", runId: 1, cycle: 2, running: true, phase: "scanning",
      totalServers: 10, processedServers: 3, successfulServers: 3, failedServers: 0,
      resumedServers: 0, currentServerId: 3223, ...overrides },
    current: { serverId: 3223, moveIndex: 50, totalMoves: 100, ...current } } };
}

test("전체 서버 진행과 현재 서버의 지도 진도를 합쳐 표시한다", () => {
  const progress = thiefProgressSnapshot(stateFor());
  assert.equal(progress.percent, 35);
  assert.equal(progress.processed, 3);
  assert.equal(progress.total, 10);
  assert.equal(progress.currentServerId, 3223);
});

test("마지막 좌표 조사 후에도 서버 결과 처리가 끝나기 전에는 100%가 아니다", () => {
  assert.equal(thiefProgressSnapshot(stateFor({ processedServers: 9 }, { moveIndex: 100 })).percent, 99.9);
  assert.equal(thiefProgressSnapshot(stateFor({ processedServers: 10, currentServerId: null })).percent, 100);
});

test("이전 서버의 지도 진도를 현재 서버에 더하지 않는다", () => {
  const progress = thiefProgressSnapshot(stateFor({}, { serverId: 3224, moveIndex: 100 }));
  assert.equal(progress.percent, 30);
  assert.equal(progress.totalMoves, 0);
});

test("새 회차는 0%로 시작하고 복구된 회차는 이전 처리 진도를 포함한다", () => {
  assert.equal(thiefProgressSnapshot(stateFor({ processedServers: 0, currentServerId: null, cycle: 3 })).percent, 0);
  const resumed = thiefProgressSnapshot(stateFor({ processedServers: 5, resumedServers: 5, currentServerId: null }));
  assert.equal(resumed.percent, 50);
  assert.equal(resumed.resumed, 5);
});

test("중지 시 부분 진도를 보존하며 실패 서버를 성공으로 표시하지 않는다", () => {
  const state = stateFor({ successfulServers: 2, failedServers: 1 });
  state.watch133.running = false;
  state.watch133.stopping = true;
  const progress = thiefProgressSnapshot(state);
  assert.equal(progress.percent, 35);
  assert.equal(progress.running, false);
  assert.equal(progress.stopping, true);
  assert.equal(progress.successful, 2);
  assert.equal(progress.failed, 1);
});

test("다른 조사나 새로운 실행의 상태에 도둑찾기 바를 섞지 않는다", () => {
  const state = stateFor();
  state.watch133.runId = 2;
  assert.equal(thiefProgressSnapshot(state), null);
  state.watch133.runId = 1;
  state.watch133.operation = "quickReward";
  assert.equal(thiefProgressSnapshot(state), null);
  state.watch133.operation = null;
  state.fullScan = { running: true };
  assert.equal(thiefProgressSnapshot(state), null);
});

test("빈 목록과 잘못된 진도에서 NaN이나 범위 밖 백분율을 표시하지 않는다", () => {
  assert.equal(thiefProgressSnapshot(stateFor({ totalServers: 0, processedServers: 0 })).percent, 0);
  assert.equal(thiefProgressSnapshot(stateFor({ totalServers: Infinity })).percent, 0);
  assert.equal(thiefProgressSnapshot(stateFor({ processedServers: -1 }, { moveIndex: -10 })).percent, 0);
});

const core = await readFile(new URL("../../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js", import.meta.url), "utf8");
const functionSource = core.slice(core.indexOf("    async function runThiefShareWatchForServers(serverIds, overrides = {})"),
  core.indexOf("    TOPWAR.watchPointTypeOnServers = runThiefShareWatchForServers;"));

async function runFixture({ interrupt = false, resume = false, cycles = 1 } = {}) {
  const state = { watch133: {}, connectionGuard: {} };
  const atStart = [], beforeReport = [], cycleEnds = [], calls = [];
  const topwar = { mapSurveyServerIds: ids => ids,
    watchPointTypeAndNotify: async options => {
      calls.push(options.serverId);
      state.watch133.current = { serverId: options.serverId, moveIndex: 0, totalMoves: 10 };
      atStart.push(thiefProgressSnapshot(state));
      state.watch133.current.moveIndex = interrupt ? 5 : 10;
      beforeReport.push(thiefProgressSnapshot(state));
      if (interrupt) state.watch133.running = false;
      const success = options.serverId !== 2;
      return { ok: success && !interrupt, completed: success && !interrupt, stopped: interrupt,
        serverId: options.serverId, moveIndex: interrupt ? 5 : 10, totalMoves: 10 };
    }, sleep: async () => {
      if (state.watch133.thiefProgress.phase === "cycleWaiting") {
        cycleEnds.push(thiefProgressSnapshot(state));
        if (cycleEnds.length >= cycles) state.watch133.running = false;
      }
    }
  };
  const context = vm.createContext({ state, TOPWAR: topwar, window: {
    TOPWAR_RECOVERY: { consumeResumeServerList: (_mode, ids) => resume ? ids.slice(1) : ids, updateServer() {} }
  }, parseServerIdsStrict: ids => [...ids], getDefaultWatchOptions: (serverId, options) => ({ ...options, serverId }),
  console: { log() {}, warn() {} } });
  const run = vm.runInContext(`(${functionSource.trim()})`, context);
  await run([1, 2, 3]);
  return { state, atStart, beforeReport, cycleEnds, calls };
}

test("실제 도둑찾기 루프는 기존 서버 순서를 유지하면서 처리/실패 통계만 추가한다", async () => {
  const f = await runFixture();
  assert.deepEqual(f.calls, [1, 2, 3]);
  assert.deepEqual(f.atStart.map(p => p.processed), [0, 1, 2]);
  assert.equal(f.beforeReport.at(-1).percent, 99.9);
  assert.equal(f.cycleEnds[0].percent, 100);
  assert.equal(f.cycleEnds[0].successful, 2);
  assert.equal(f.cycleEnds[0].failed, 1);
});

test("실제 루프의 복구 및 다음 회차 초기화와 수동 중지를 구분한다", async () => {
  const resumed = await runFixture({ resume: true, cycles: 2 });
  assert.deepEqual(resumed.calls, [2, 3, 1, 2, 3]);
  assert.equal(resumed.atStart[0].resumed, 1);
  assert.equal(resumed.atStart[0].percent, 33.3);
  assert.equal(resumed.atStart[2].percent, 0);
  const stopped = await runFixture({ interrupt: true });
  const progress = thiefProgressSnapshot(stopped.state);
  assert.deepEqual(stopped.calls, [1]);
  assert.equal(progress.processed, 0);
  assert.equal(progress.percent, 16.6);
  assert.equal(progress.running, false);
});
