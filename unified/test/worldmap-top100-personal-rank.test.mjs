import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const core = await readFile(
  new URL("../../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js", import.meta.url),
  "utf8"
);

function extract(start, end) {
  const from = core.indexOf(start);
  const to = core.indexOf(end, from);
  assert.ok(from >= 0, `${start} 시작점을 찾지 못했습니다.`);
  assert.ok(to > from, `${end} 종료점을 찾지 못했습니다.`);
  return core.slice(from, to).trim();
}

test("개인랭킹 준비는 게임이 관리하는 배열 참조를 교체하지 않는다", () => {
  const rows = [{ uid: "1" }, { uid: "2" }];
  const component = { _rankList: rows };
  const logs = [];
  const context = vm.createContext({
    rankCaptureSnapshot: componentName => ({
      component,
      componentName,
      active: false,
      rowsReference: rows,
      count: rows.length,
      fingerprint: "2#1|2",
      capturedAt: 1
    }),
    pushLog: (message, data) => logs.push({ message, data })
  });
  const source = extract(
    "function prepareRankCapture(componentName)",
    "function expectedRankCount(componentName"
  );
  const prepareRankCapture = vm.runInContext(`(${source})`, context);

  const snapshot = prepareRankCapture("WorldServerPowerRank");

  assert.strictEqual(component._rankList, rows);
  assert.equal(rows.length, 0);
  assert.equal(snapshot.cacheCleared, true);
  assert.equal(logs[0].data.previousCount, 2);
});

test("개인랭킹 데이터가 멈추면 재시도 가능한 오류로 즉시 전환한다", async () => {
  let now = 0;
  const updates = [];
  const component = { _rankList: [] };
  const context = vm.createContext({
    Date: { now: () => (now += 1000) },
    getComponentSafe: () => component,
    componentIsActive: () => true,
    rankListFingerprint: rows => `${rows.length}#`,
    expectedRankCount: () => 100,
    rankProgressPhase: () => "collecting-personal",
    throwIfStopped() {},
    updateProgress: value => updates.push(value),
    pushLog() {},
    copyRankRows: () => [],
    sleep: async () => {}
  });
  const source = extract(
    "async function waitForRankList(componentName",
    "function getServerPowerRankRaw()"
  );
  const waitForRankList = vm.runInContext(`(${source})`, context);

  await assert.rejects(
    waitForRankList("WorldServerPowerRank", {
      rankDataTimeoutMs: 20000,
      rankDataStallTimeoutMs: 1000,
      rankPollIntervalMs: 1
    }),
    error => {
      assert.equal(error.code, "TOP100_RANK_DATA_STALLED");
      assert.equal(error.currentCount, 0);
      assert.equal(error.requiredCount, 100);
      return true;
    }
  );
  assert.ok(updates.some(row => row.phase === "collecting-personal"));
});

test("멈춘 개인랭킹 창만 닫고 다시 열어 같은 서버 수집을 이어간다", async () => {
  let panelActive = false;
  let openCount = 0;
  let waitCount = 0;
  let closeCount = 0;
  const progress = [];
  const logs = [];
  const context = vm.createContext({
    getSettings: options => options,
    throwIfStopped() {},
    prepareRankCapture: componentName => ({ componentName }),
    openRankPanelByJavaPoint: async () => {
      openCount++;
      panelActive = true;
      return { ok: true };
    },
    waitForRankList: async () => {
      waitCount++;
      if (waitCount === 1) {
        const error = new Error("rank stalled");
        error.code = "TOP100_RANK_DATA_STALLED";
        error.currentCount = 57;
        error.requiredCount = 100;
        throw error;
      }
      return { rows: Array.from({ length: 100 }, (_, rank) => ({ rank: rank + 1 })) };
    },
    isStopError: () => false,
    pushLog: (message, data) => logs.push({ message, data }),
    updateProgress: value => progress.push(value),
    expectedRankCount: () => 100,
    componentIsActive: () => panelActive,
    closeByJavaBackPoint: async () => {
      closeCount++;
      panelActive = false;
      return { ok: true };
    },
    top100UiFatal: message => new Error(message),
    sleep: async () => {}
  });
  const source = extract(
    "async function collectRankPanelWithRetry(kind",
    "async function collectByClick(serverId"
  );
  const collectRankPanelWithRetry = vm.runInContext(`(${source})`, context);

  const result = await collectRankPanelWithRetry("personal", {
    personalRankDataRetryCount: 2,
    rankDataRetryDelayMs: 0
  });

  assert.equal(result.attempt, 2);
  assert.equal(result.rank.rows.length, 100);
  assert.equal(openCount, 2);
  assert.equal(closeCount, 1);
  assert.equal(logs.length, 1);
  assert.ok(progress.some(row => row.phase === "retrying-personal"));
});
