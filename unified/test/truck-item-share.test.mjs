import test from "node:test";
import assert from "node:assert/strict";
import { TRUCK_ITEM_IDS, matchTruckItems, dispatchTruckShare } from "../src/features/trucks/item-share.js";
const settings = { shareChannel: "길드", highCatalystId: 1, mediumCatalystId: 2, mediumChipBoxId: 3, chipBoxId: 4 };
const rows = (...pairs) => pairs.map(([itemId, itemCount]) => ({ itemId, itemCount }));
test("target items alone and combined, excluding unrelated cargo", () => {
  for (const rewards of [rows([1, 1]), rows([3, 1]), rows([2, 2]), rows([2, 1], [2, 1]), rows([4, 2]), rows([2, 1], [4, 1])])
    assert.equal(matchTruckItems(rewards, settings).matched, true);
  for (const rewards of [[], rows([2, 1]), rows([2, 1], [99, 100]), rows([4, 1]), rows([4, 1], [99, 100])])
    assert.equal(matchTruckItems(rewards, settings).matched, false);
  assert.throws(() => matchTruckItems([], { ...settings, highCatalystId: "" }));
  assert.throws(() => matchTruckItems(undefined, settings));
});
test("verified IDs distinguish chip boxes from their reward table IDs", () => {
  const verified = { ...TRUCK_ITEM_IDS, shareChannel: "월드" };
  for (const rewards of [rows([820016, 1]), rows([69359, 1]), rows([820015, 1], [69159, 1]), rows([69159, 2])])
    assert.equal(matchTruckItems(rewards, verified).matched, true);
  for (const rewards of [rows([400009, 1]), rows([400001, 2]), rows([820015, 1]), rows([69159, 1])])
    assert.equal(matchTruckItems(rewards, verified).matched, false);
});
function fixture() {
  const calls = [];
  return { calls, controller: { _truckInfo: { truckId: "4970388464665506821" }, onBtnClickShare() { calls.push("open"); } },
    channel: "길드", chat: { findNewChatListPanel: () => null, async waitForNewChatListPanel() { return { ok: true }; },
      clickNewChatListPanelButton(channel) { calls.push(channel); return { ok: true }; } },
    attempted: new Set(), stopped: () => false, wait: async () => {}, onDispatch() {} };
}
test("uses selected channel and retains exact long truck ID for deduplication", async () => {
  const f = fixture();
  assert.equal((await dispatchTruckShare(f)).dispatched, true);
  assert.equal((await dispatchTruckShare(f)).duplicate, true);
  assert.deepEqual(f.calls, ["open", "길드"]);
  f.channel = "월드";
  assert.equal((await dispatchTruckShare(f)).dispatched, true);
  assert.equal(f.calls.at(-1), "월드");
});
test("stop before or during dialog wait prevents sending", async () => {
  const f = fixture(); f.stopped = () => true;
  assert.equal((await dispatchTruckShare(f)).stopped, true);
  assert.deepEqual(f.calls, []);
  let stopped = false;
  f.stopped = () => stopped;
  f.chat.waitForNewChatListPanel = async () => { stopped = true; return { ok: true }; };
  await assert.rejects(dispatchTruckShare(f), /중지됨/);
  assert.deepEqual(f.calls, ["open"]);
});
test("uncertain dispatch is not retried", async () => {
  const f = fixture();
  f.chat.clickNewChatListPanelButton = () => { throw new Error("uncertain"); };
  await assert.rejects(dispatchTruckShare(f), /uncertain/);
  assert.equal((await dispatchTruckShare(f)).duplicate, true);
});
test("existing or lingering channel dialog stops processing", async () => {
  const f = fixture();
  f.chat.findNewChatListPanel = () => ({});
  await assert.rejects(dispatchTruckShare(f), /기존 채널/);
  assert.deepEqual(f.calls, []);
  f.chat.findNewChatListPanel = () => null;
  f.chat.clickNewChatListPanelButton = () => { f.chat.findNewChatListPanel = () => ({}); return { ok: true }; };
  await assert.rejects(dispatchTruckShare(f), /남아 있습니다/);
  assert.equal((await dispatchTruckShare(f)).duplicate, true);
});
