import test from "node:test";
import assert from "node:assert/strict";
import { enterTruckList, selectTruckEntry, waitTruckCards } from "../src/features/trucks/navigation.js";
test("first start waits for cards to load without a second click and respects stop", async () => {
  let ticks = 0;
  const options = { read: () => ticks >= 5, stopped: () => false, status: () => {}, wait: async () => { ticks++; } };
  assert.equal(await waitTruckCards(options), true);
  assert.equal(ticks, 5);
  assert.equal(await waitTruckCards({ ...options, stopped: () => true }), false);
  await assert.rejects(waitTruckCards({ ...options, read: () => false }), /시간 초과/);
});

test("only the recorded purpose 28 entry is used", () => {
  const truck = { _nowData: { purpose: 28 }, jumpClick() {} };
  assert.equal(selectTruckEntry([{ _nowData: { purpose: 15 }, jumpClick() {} }, truck]), truck);
  assert.throws(() => selectTruckEntry([]));
  assert.throws(() => selectTruckEntry([truck, truck]));
});
test("daily menu, truck entry, and intercept tab open in order", async () => {
  const calls = [], scene = { children: [] };
  const add = c => scene.children.push({ activeInHierarchy: true, _components: [c] });
  const main = { __classname__: "TruckMainPanel", toggleList: [{ node: { activeInHierarchy: true, _components: [{ string: "강탈 기록" }] }, check() { calls.push("tab"); } }],
    onToggleChange() { add({ __classname__: "TruckMainInterceptNode" }); } };
  add({ __classname__: "DailyQuestNodeComponent", showDailyQuest() { calls.push("daily"); add({ __classname__: "openBuildingViewCell", _nowData: { purpose: 28 }, jumpClick() { calls.push("truck"); add(main); } }); } });
  const options = { cc: { director: { getScene: () => scene } }, wait: async () => {} };
  assert.equal(await enterTruckList(options), main);
  assert.deepEqual(calls, ["daily", "truck", "tab"]);
  await enterTruckList(options);
  assert.deepEqual(calls, ["daily", "truck", "tab"]);
  await assert.rejects(enterTruckList({ ...options, stopped: () => true }), /중지/);
});
