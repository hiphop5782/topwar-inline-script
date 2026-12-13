import test from "node:test";
import assert from "node:assert/strict";
import { rewardShareMatches, cleanupRewardWindows } from "../src/features/rewards/collect.js";
test("reward sharing requires matching type, server, coordinates and expiry", () => {
  const row = { serverId:864, x:408, y:408, cityReward:{endTimeMilli:1797179752128} };
  const data = {t:48,p:{x:408,y:408},extra:{jumpServerId:864,expireTime:1797179752.128}};
  assert.equal(rewardShareMatches(data,row),true);
  assert.equal(rewardShareMatches({...data,t:49},row),false);
  assert.equal(rewardShareMatches({...data,p:{x:409,y:408}},row),false);
  assert.equal(rewardShareMatches({...data,extra:{...data.extra,jumpServerId:1}},row),false);
  assert.equal(rewardShareMatches({...data,extra:{...data.extra,expireTime:0}},row),false);
});
test("failure cleanup closes only new windows and respects user interruption", async () => {
  let closed = 0;
  const old = { _chatShareLinkData: {}, close() { throw new Error("existing window"); } };
  const fresh = { _chatShareLinkData: {}, close() { closed++; } };
  const options = { stopped: () => false, busy: () => false, read: () => closed ? [old] : [old, fresh], wait: async () => {} };
  assert.equal(await cleanupRewardWindows(new Set([old]), options), true);
  assert.equal(closed, 1);
  closed = 0;
  assert.equal(await cleanupRewardWindows(new Set([old]), { ...options, stopped: () => true }), false);
  assert.equal(closed, 0);
  assert.equal(await cleanupRewardWindows(new Set([old]), { ...options, read: () => [old, { _chatShareLinkData: {} }] }), false);
});
