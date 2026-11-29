import test from "node:test";
import assert from "node:assert/strict";
import { collectServerWarRanking, rankingCsv, rankingRows, rankingTsv, selectGameToggle } from "../src/features/server-war/ranking.js";

test("시트 복사는 UID를 텍스트로 유지하고 닉네임이 셀을 분리하거나 수식이 되지 않게 한다", () => {
  const rows = rankingRows([{ uid: "001234567890123456", playerInfo: { username: '=A1\t이름\n다음' }, score: "123.0" }]);
  const lines = rankingTsv(rows).split("\n");
  assert.equal(lines.length, 2);
  assert.equal(lines[1].split("\t").length, 7);
  assert.equal(lines[1].split("\t")[1], "'001234567890123456");
  assert.equal(lines[1].split("\t")[2], "'=A1 이름 다음");
});

test("checkEvents가 빈 활동 탭도 런타임 toggle 이벤트로 선택한다", async () => {
  let selected = false;
  const toggle = { node: { activeInHierarchy: true }, checkEvents: [],
    _emitToggleEvents() { selected = true; } };
  await selectGameToggle({}, toggle, () => selected, "서버전");
  assert.equal(selected, true);
  assert.equal(toggle.checkEvents.length, 0);
});

test("check가 이미 이벤트를 실행하면 다시 호출하지 않는다", async () => {
  let calls = 0;
  const toggle = { node: { activeInHierarchy: true }, checkEvents: [],
    check() { calls++; }, _emitToggleEvents() { calls++; } };
  await selectGameToggle({}, toggle, () => calls > 0, "서버전");
  assert.equal(calls, 1);
});

test("177명 전체와 문자열 UID를 보존하고 CSV 특수문자를 처리한다", () => {
  const raw = Array.from({ length: 177 }, (_, i) => ({
    uid: `900719925474099${i}`, score: `${177 - i}.0`, serverId: 3223,
    playerInfo: JSON.stringify({ username: i ? `유저${i}` : '=A1,"이름"' })
  }));
  const rows = rankingRows(raw);
  assert.equal(rows.length, 177);
  assert.equal(rows[176].rank, 177);
  assert.equal(rows[176].uid, raw[176].uid);
  const csv = rankingCsv(rows);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.split("\r\n").length, 178);
  assert.ok(csv.includes('"\'=A1,""이름"""'));
});

function fixture({ existing = false, fail = false } = {}) {
  class Toggle {}
  const makeNode = name => ({ name, activeInHierarchy: true, children: [], _components: [],
    getComponent(type) { return type === Toggle ? this.toggle : this.button; } });
  const scene = makeNode("Home");
  const add = (node, component) => {
    component.node = node;
    node._components.push(component);
    scene.children.push(node);
    return component;
  };
  const manager = add(makeNode("UICanvas"), { type: "UIManagerImpl", DataPool: {} });
  const activity = { type: "ActivityComponent", _curShowActivityId: existing ? 42 : 1,
    _toggleHandlerByActivityId: {} };
  const cross = { type: "CrossServerActivity", _CurrentPage: 1 };
  const rank = { type: "CrossServerKillRank", _rankList: [{ uid: "123", score: "9", playerInfo: '{}' }] };
  const toggles = {};
  const toggle = (key, callback, handler = "tab", data = "") => {
    const t = { node: makeNode(key), isChecked: false,
      checkEvents: [{ handler, customEventData: data, emit: callback }] };
    toggles[key] = t;
    return t;
  };
  activity._toggleHandlerByActivityId[20200326] = { toggleComponent: toggle("server", () => {
    activity._curShowActivityId = 20200326;
    if (!scene.children.includes(cross.node)) {
      add(makeNode("Cross"), cross);
      add(makeNode("Rank"), rank);
    }
  }) };
  activity._toggleHandlerByActivityId[42] = { toggleComponent: toggle("original", () => {
    activity._curShowActivityId = 42;
  }) };
  toggle("toggle3", () => { cross._CurrentPage = 3; }, fail ? "changed" : "onToggleClick", "3");
  const frame = makeNode("frame");
  frame._components.push({ dataInfo: { name: "prefabActivityNew" } });
  const open = () => { add(makeNode("Activity"), activity); manager.DataPool.prefabActivityNew = frame; };
  if (existing) open();
  const entry = makeNode("IconActivityRegular");
  entry.button = { clickEvents: [{ emit: open }] };
  scene.children.push(entry);
  let closed = 0;
  manager.CloseUI = info => {
    assert.equal(info.name, "prefabActivityNew");
    closed++;
    delete manager.DataPool.prefabActivityNew;
  };
  const cc = { Toggle, Button: class {}, director: { getScene: () => scene },
    js: { getClassName: c => c.type },
    find: p => ({ getComponent: () => toggles[p.split("/").at(-1)] }),
    Component: { EventHandler: { emitEvents: events => [...events].forEach(e => e.emit()) } } };
  return { cc, activity, manager, closed: () => closed };
}

test("바깥 화면에서 수집 후 자신이 연 프레임을 닫는다", async () => {
  const f = fixture();
  const result = await collectServerWarRanking({ cc: f.cc });
  assert.equal(result.count, 1);
  assert.equal(f.closed(), 1);
  assert.equal(result.restoreError, undefined);
});

test("기존 활동창은 원래 탭으로 복귀한다", async () => {
  const f = fixture({ existing: true });
  await collectServerWarRanking({ cc: f.cc });
  assert.equal(f.activity._curShowActivityId, 42);
  assert.equal(f.closed(), 0);
});

test("개인랭킹 진입 실패 시에도 새 활동창을 닫는다", async () => {
  const f = fixture({ fail: true });
  await assert.rejects(collectServerWarRanking({ cc: f.cc }), /연결이 변경/);
  assert.equal(f.closed(), 1);
});
