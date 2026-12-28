import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRewards, loadRewards, moveToReward } from "../src/features/rewards/index.js";
const row = () => ({ serverId: 123, x: 45, y: 67, cityReward: { itemId: 260617002, endTimeMilli: Date.now() + 60000 } });
test("남은 시간과 무관하게 최근 발견순이며 발견 시각 누락은 마지막이다", () => {
  const base = row();
  const older = { ...base, x: 1, cityRewardSeenAt: "2026-12-08T00:00:00Z", cityReward: { ...base.cityReward, endTimeMilli: Date.now() + 120000 } };
  const newer = { ...base, x: 2, foundAt: "2026-12-08T00:01:00Z" };
  const unknown = { ...base, x: 3 };
  assert.deepEqual(normalizeRewards({ locations: [unknown, older, newer] }).map(r => r.x), [2, 1, 3]);
});
test("홈페이지와 같은 최신 API를 캐시 없이 우선 조회한다", async () => {
  const result = await loadRewards(async (url, options) => {
    assert.equal(new URL(url).origin + new URL(url).pathname, "https://datahub.progamer.info/api/v1/data/city-rewards");
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "omit");
    return { ok: true, json: async () => ({ locations: [row()] }) };
  });
  assert.equal(result.fallback, false);
  assert.equal(result.rows.length, 1);
});
test("보상 목록은 만료·잘못된 좌표·중복을 제외한다", () => {
  const good = row();
  assert.deepEqual(normalizeRewards({ locations: [good, good, { ...good, x: null },
    { ...good, cityReward: { ...good.cityReward, endTimeMilli: 1 } }] }).map(r => r.x), [45]);
});
test("공개 목록 장애 시 대체 주소를 사용하고 인증정보를 보내지 않는다", async () => {
  let calls = 0;
  const result = await loadRewards(async (url, options) => {
    assert.equal(options.credentials, "omit");
    if (++calls === 1) throw new Error("offline");
    return { ok: true, json: async () => ({ locations: [row()] }) };
  });
  assert.equal(calls, 2); assert.equal(result.rows.length, 1);
});
test("전체 월드맵이 아닌 실제 지도에서 대상 서버와 좌표로 이동한다", async () => {
  const calls = [];
  await moveToReward(row(), {
    TOPWAR_NAV: { goto: async target => { calls.push(target); return { ok: true }; } },
    TOPWAR: { moveMapToStableUnified: async (x, y, options) => {
      calls.push([x, y, options.serverId, options.scale]); return { ok: true };
    } }
  });
  assert.deepEqual(calls, ["WORLD", [45, 67, 123, 1]]);
});
test("조사 중이거나 만료된 보상은 이동하지 않는다", async () => {
  await assert.rejects(moveToReward(row(), { TOPWAR_RECOVERY: { hasActiveAutomation: () => true } }), /중지/);
  await assert.rejects(moveToReward({ ...row(), cityReward: { endTimeMilli: 1 } }, {}), /만료/);
});
test("지도 진입 실패는 좌표 이동을 실행하지 않는다", async () => {
  await assert.rejects(moveToReward(row(), {
    TOPWAR_NAV: { goto: async () => ({ ok: false }) },
    TOPWAR: { moveMapToStableUnified: () => assert.fail("unexpected move") }
  }), /실제 지도/);
});
import { createRewardsPage } from '../src/features/rewards/index.js';
test('integrated city task respects filters, skips duplicates and never shares chat',async t=>{
  const keys=new Map(), nodes=new Map(), calls=[];
  const element=()=>({dataset:{},style:{},value:'',append(){},setAttribute(){},replaceChildren(){},addEventListener(){},
    querySelector(key){if(!nodes.has(key))nodes.set(key,element());return nodes.get(key);}});
  const locations=[123,456,456].map((serverId,i)=>({...row(),serverId,x:i,cityReward:{...row().cityReward,instanceId:i+1}}));
  for(const [key,value] of Object.entries({
    window:new EventTarget(),document:{createElement:element},
    localStorage:{getItem:k=>keys.get(k),setItem:(k,v)=>keys.set(k,v)},
    fetch:async()=>({ok:true,json:async()=>({locations})})
  })){
    const before=globalThis[key];globalThis[key]=value;t.after(()=>{globalThis[key]=before;});
  }
  const page=createRewardsPage({collect:async(r,channel,opt)=>{
    calls.push([r.serverId,r.x,channel]);opt.beforeClaim();opt.onReceived();
  }});
  try{
    nodes.get('input').value='456';
    const task=page.rewardTask;
    for(let i=0;i<3;i++){
      await task.on();assert.ok(task.state().idle,task.state().message);task.off();
      assert.equal(calls.length,Math.min(i+1,2));
    }
    assert.deepEqual(calls,[[456,1,'공유 안 함'],[456,2,'공유 안 함']]);
    assert.equal(task.state().count,2);
  }finally{page.destroy();}
});
