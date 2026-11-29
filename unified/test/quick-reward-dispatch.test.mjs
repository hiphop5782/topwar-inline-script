import test from "node:test";
import assert from "node:assert/strict";
import { createDispatchClient } from "../src/features/quick-reward/client.js";
import { runQuickRewardDispatch, startLeaseGuard, successfullyScanned } from "../src/features/quick-reward/runner.js";
import { serverProgressItems } from "../src/features/quick-reward/progress.js";

test("배정 목록의 순서를 유지하고 현재 서버 하나만 강조한다", () => {
  const detail = { running: true, serverIds: [4, 2, 9, 1], currentServerId: 9,
    completedServerIds: [4], failedServerIds: [2] };
  assert.deepEqual(serverProgressItems(detail), [
    { serverId: 4, state: "completed" }, { serverId: 2, state: "failed" },
    { serverId: 9, state: "current" }, { serverId: 1, state: "pending" }
  ]);
  assert.equal(serverProgressItems({ ...detail, running: false }).some(item => item.state === "current"), false);
});

test("현재 서버 진행 알림에는 배정 목록과 완료 상태의 독립된 스냅샷을 담는다", async () => {
  const f = fixture([assigned([1, 2]), { status: "COMPLETE", cycle: 1 }]);
  await runQuickRewardDispatch(f.options);
  const scans = f.notices.filter(detail => detail.phase === "scanning");
  assert.deepEqual(scans.map(detail => detail.currentServerId), [1, 2]);
  assert.deepEqual(scans[0].serverIds, [1, 2]);
  assert.deepEqual(scans[0].completedServerIds, []);
  assert.deepEqual(scans[1].completedServerIds, [1]);
  assert.deepEqual(f.notices.at(-1).completedServerIds, [1, 2]);
  assert.equal(f.notices.at(-1).currentServerId, null);
});

const uploaded = { ok: true, completed: true, rewardUpload: { ok: true }, rewardCount: 0 };
const assigned = (ids, cycle = 1, token = `lease-${cycle}`) => ({ status: "ASSIGNED", cycle,
  leaseToken: token, serverIds: ids, expiresAt: new Date(Date.now() + 180000).toISOString(), heartbeatIntervalMillis: 30000 });
function fixture(responses, scan = async () => uploaded) {
  const calls = [], scanned = [], notices = [];
  const state = { watch133: {}, ui: {}, connectionGuard: {} };
  const options = {
    state, topwar: { mapCtrl: () => ({}), clearCollected() {} }, requestedCount: 10,
    workerId: "worker-1", betweenServerDelay: 0,
    guardFactory: () => ({ error: () => null, stop: async () => {} }),
    notify: detail => notices.push(detail),
    client: { async request(operation, body) {
      calls.push({ operation, body: structuredClone(body) });
      const response = responses.shift();
      if (response instanceof Error) throw response;
      assert.ok(response, `Unexpected request: ${operation}`);
      return response;
    } },
    scanServer: async (id, meta) => { scanned.push({ id, meta }); return scan(id, state); }
  };
  return { options, calls, scanned, notices, state };
}

test("분배 요청 재시도는 같은 요청 ID와 인증을 유지하고 업로드 큐를 사용하지 않는다", async () => {
  const requests = [];
  const client = createDispatchClient({ baseUrl: "https://example.test/", scannerId: "city-1", key: "test-key" }, {
    uuid: () => "request-1", delay: async () => {}, fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (requests.length === 1) throw new Error("network failure after acceptance");
      return { ok: true, json: async () => assigned([1]) };
    }
  });
  await client.request("work", { workerId: "worker", requestedCount: 10 });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.headers["X-Request-Id"], requests[1].options.headers["X-Request-Id"]);
  assert.equal(requests[1].options.headers.Authorization, "Bearer test-key");
  assert.equal(requests[1].url, "https://example.test/api/v1/quick-reward/work");
  assert.equal(requests[0].options.body, requests[1].options.body);
});

test("BE API 미설치와 인증 오류는 재시도나 단독 조사 전환 없이 설명한다", async () => {
  let calls = 0;
  const client = createDispatchClient({ baseUrl: "https://example.test", scannerId: "city-1", key: "test-key" }, {
    fetchImpl: async () => { calls++; return { ok: false, status: 404, json: async () => { throw new Error("HTML"); } }; }
  });
  await assert.rejects(client.request("work", {}), /BE.*분배 API/);
  assert.equal(calls, 1);
});

test("배정받은 서버만 조사하고 0건도 업로드 성공이면 완료 보고한다", async () => {
  const f = fixture([assigned([3223, 3224]), { status: "COMPLETE", cycle: 1 }]);
  const result = await runQuickRewardDispatch(f.options);
  assert.deepEqual(f.scanned.map(r => r.id), [3223, 3224]);
  assert.deepEqual(f.calls[1].body.completedServerIds, [3223, 3224]);
  assert.deepEqual(f.calls[1].body.failedServerIds, []);
  assert.equal(f.calls[1].body.leaseToken, "lease-1");
  assert.equal(result.completedCount, 2);
  assert.equal(f.state.watch133.running, false);
  assert.equal(f.state.watch133.quickRewardOnly, false);
});

test("업로드 대기 또는 일부 지도 이동 실패는 완료가 아니라 실패 보고한다", async () => {
  const f = fixture([assigned([1, 2]), { status: "COMPLETE", cycle: 1 }], async id => id === 1
    ? { ...uploaded, rewardUpload: { ok: false, queued: true } }
    : { ...uploaded, failCount: 1 });
  await runQuickRewardDispatch(f.options);
  assert.deepEqual(f.calls[1].body.completedServerIds, []);
  assert.deepEqual(f.calls[1].body.failedServerIds, [1, 2]);
});

test("빈 활성 길드 캐시는 정상 완료지만 네트워크 901 미수신은 실패다", () => {
  assert.equal(successfullyScanned({ ok: true, completed: true, skipped: true, scanMode: "fort-fast-empty" }), true);
  assert.equal(successfullyScanned({ ...uploaded, rewardUpload: { ok: false, skipped: true } }), false);
  assert.equal(successfullyScanned({ ...uploaded, stopped: true }), false);
});

test("중간 중지는 끝낸 서버만 보고한 뒤 미완료 예약을 반납한다", async () => {
  const lease = assigned([1, 2]);
  const f = fixture([lease, { ...lease, serverIds: [2] }, { status: "RELEASED" }], async (_id, state) => {
    state.watch133.running = false;
    return uploaded;
  });
  await runQuickRewardDispatch(f.options);
  assert.deepEqual(f.scanned.map(r => r.id), [1]);
  assert.deepEqual(f.calls.map(c => c.operation), ["work", "work", "release"]);
  assert.deepEqual(f.calls[1].body.completedServerIds, [1]);
  assert.equal(f.calls[2].body.leaseToken, lease.leaseToken);
});

test("WAITING 응답은 대기하고 BE가 준 다음 회차를 따른다", async () => {
  let timestamp = Date.now();
  const f = fixture([{ status: "WAITING", cycle: 1, retryAfterMillis: 1000 }, assigned([3], 2), { status: "COMPLETE", cycle: 2 }]);
  f.options.now = () => timestamp;
  f.options.delay = async ms => { timestamp += ms; };
  const result = await runQuickRewardDispatch(f.options);
  assert.equal(result.cycle, 2);
  assert.equal(f.scanned[0].meta.cycle, 2);
  assert.ok(f.notices.some(n => n.phase === "waiting"));
  assert.equal(f.calls.length, 3);
});

test("배정 응답 도중 중지하면 받은 서버는 조사하지 않고 반납한다", async () => {
  const lease = assigned([1]);
  const f = fixture([lease, { status: "RELEASED" }]);
  const request = f.options.client.request;
  f.options.client.request = async (...args) => {
    const result = await request(...args);
    if (args[0] === "work") f.state.watch133.running = false;
    return result;
  };
  await runQuickRewardDispatch(f.options);
  assert.equal(f.scanned.length, 0);
  assert.equal(f.calls[1].operation, "release");
});

test("재정렬 과정에서 배정 목록 밖 서버가 생기면 조사하지 않는다", async () => {
  const f = fixture([assigned([1]), { status: "RELEASED" }]);
  f.options.order = () => [99];
  const result = await runQuickRewardDispatch(f.options);
  assert.equal(result.ok, false);
  assert.equal(f.scanned.length, 0);
  assert.equal(f.calls[1].operation, "release");
});

test("예약을 잃으면 추가 서버 조사와 완료 보고를 중지한다", async () => {
  const conflict = Object.assign(new Error("lease conflict"), { status: 409 });
  const f = fixture([assigned([1, 2]), { status: "RELEASED" }]);
  let leaseError;
  f.options.guardFactory = ({ onLost }) => ({ error: () => leaseError,
    stop: async () => {}, lose() { leaseError = conflict; onLost(conflict); } });
  const originalFactory = f.options.guardFactory;
  let guard;
  f.options.guardFactory = options => (guard = originalFactory(options));
  f.options.scanServer = async id => { f.scanned.push({ id }); guard.lose(); return uploaded; };
  const result = await runQuickRewardDispatch(f.options);
  assert.equal(result.ok, false);
  assert.equal(f.scanned.length, 1);
  assert.deepEqual(f.calls.map(c => c.operation), ["work", "release"]);
});

test("예약 연장은 완료 보고보다 먼저 종료되며 반납 이후에는 실행되지 않는다", async () => {
  const lease = assigned([1]);
  let timestamp = Date.now(), tick, cleared = false, finish;
  let lost;
  const pendingResponse = new Promise(resolve => { finish = resolve; });
  const guard = startLeaseGuard({ lease, workerId: "worker", now: () => timestamp,
    client: { request: () => pendingResponse }, onLost: error => { lost = error; },
    setTimer: callback => { tick = callback; return 7; }, clearTimer: id => { assert.equal(id, 7); cleared = true; }
  });
  timestamp += 31000;
  tick();
  let stopped = false;
  const stop = guard.stop().then(() => { stopped = true; });
  await Promise.resolve();
  assert.equal(stopped, false);
  finish({ status: "RENEWED", cycle: lease.cycle, leaseToken: lease.leaseToken,
    expiresAt: new Date(timestamp + 180000).toISOString() });
  await stop;
  assert.equal(stopped, true);
  assert.equal(cleared, true);
  assert.equal(lost, undefined);
});

test("예약 만료 시 스캔을 중지하도록 알린다", async () => {
  let timestamp = Date.now(), tick, lost;
  const lease = { ...assigned([1]), expiresAt: new Date(timestamp + 5000).toISOString() };
  const guard = startLeaseGuard({ lease, workerId: "worker", now: () => timestamp,
    client: { request() { throw new Error("heartbeat should not start"); } },
    onLost: error => { lost = error; }, setTimer: fn => { tick = fn; return 1; }, clearTimer() {}
  });
  timestamp += 5000;
  tick();
  assert.match(lost.message, /예약 유지 시간/);
  await guard.stop();
});
