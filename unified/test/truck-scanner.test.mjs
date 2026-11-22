import test from "node:test";
import assert from "node:assert/strict";
import { buildTruckKey, buildTruckUploadPayload, closeTruckDetailWithVerification, createTruckUploadQueue, extractTruckIdentity, extractFormations, extractVisibleFormation, findTruckPanel, isTruckDismissButton, truckDetailScope, truckUiRoots, parsePower } from "../src/features/trucks/scanner.js";
import { checkTruckHeroes, EXCLUDED_HERO_NAMES } from "../src/features/trucks/hero-filter.js";

const uploadRecord = (overrides = {}) => ({
  ownerId: "123456789", ownerServerId: 3800, nickname: "test", power: 390000000,
  observedAt: "2026-11-19T01:00:00Z", heroes: [{ heroId: 240, level: 120 }],
  troops: [{ slot: 1, armyId: 20103, count: 20 }], ...overrides
});

test("truck identity accepts explicit owner UID but never truck or hero IDs", () => {
  assert.equal(extractTruckIdentity({ playerInfo: '{"uid":"123456789"}' }), "123456789");
  assert.equal(extractTruckIdentity({ id: 99, formations: [{ heroes: [{ id: 240 }] }] }), null);
  assert.equal(extractTruckIdentity({ ownerUid: 9007199254740992 }), null);
});

test("truck payload groups UID/branch with latest snapshot and leaves Cross ranking metadata absent", () => {
  const { payload, skipped } = buildTruckUploadPayload([
    uploadRecord(), uploadRecord({ power: 100000000, observedAt: "2026-11-18T01:00:00Z" }),
    uploadRecord({ heroes: [{ heroId: 338 }], troops: [{ armyId: 30103, count: 22 }] })
  ]);
  assert.equal(skipped, 0);
  assert.equal(payload.results.length, 1);
  const player = payload.results[0];
  assert.equal(player.branches.navy.power, 390000000);
  assert.equal(player.branches.air.totalArmy, 22);
  assert.equal(player.branches.navy.formations[0].heroes[0].id, 240);
  assert.equal(player.branches.navy.source, "truck");
  assert.equal(player.branches.army, null);
  assert.equal("rankingPower" in player, false);
  assert.equal("rank" in player, false);
});

test("truck payload excludes unidentified, ambiguous and incomplete records", () => {
  const { payload, skipped } = buildTruckUploadPayload([
    uploadRecord({ ownerId: null }), uploadRecord({ troops: [{ armyId: 10103, count: 20 }] }),
    uploadRecord({ troops: [{ armyId: null, count: 20 }] }), uploadRecord({ power: null })
  ]);
  assert.equal(payload.results.length, 0);
  assert.equal(skipped, 4);
});

test("every named excluded hero vetoes the entire formation; names use exact normalized matching", () => {
  for (const name of EXCLUDED_HERO_NAMES) {
    const heroes = [{ id: 240 }, { name }];
    assert.equal(checkTruckHeroes(heroes).allowed, false, name);
    assert.equal(buildTruckUploadPayload([uploadRecord({ heroes })]).payload.results.length, 0, name);
  }
  assert.equal(checkTruckHeroes([{ name: " 록필드 " }]).reason, "excluded");
  assert.equal(checkTruckHeroes([{ id: 999999 }]).reason, "unidentified");
  for (const name of ["라일라", "집시 데인저", "포", "스트라이커 유레카", "세라", "엘라", "로어"]) {
    assert.equal(checkTruckHeroes([{ name }]).allowed, true, name);
  }
});

test("highest power wins even when a lower power was collected later", () => {
  const { payload } = buildTruckUploadPayload([
    uploadRecord(), uploadRecord({ power: 100000000, observedAt: "2026-11-20T00:00:00Z" })
  ]);
  assert.equal(payload.results[0].branches.navy.power, 390000000);
});

test("queue counts unique players, sends ten, flushes remainder and keeps highest after sending", async () => {
  const batches = [];
  const queue = createTruckUploadQueue(async payload => batches.push(payload));
  for (let i = 1; i <= 9; i++) queue.add(uploadRecord({ ownerId: String(i) }));
  queue.add(uploadRecord({ ownerId: "1", power: 400000000 }));
  queue.add(uploadRecord({ ownerId: "1", heroes: [{ id: 338 }], troops: [{ armyId: 30103, count: 20 }] }));
  await queue.flush();
  assert.equal(batches.length, 0);
  queue.add(uploadRecord({ ownerId: "10" }));
  await queue.flush();
  assert.equal(batches[0].results.length, 10);
  assert.equal(batches[0].results[0].branches.navy.power, 400000000);
  assert.ok(batches[0].results[0].branches.air);
  assert.equal(queue.add(uploadRecord({ ownerId: "1", power: 100000000 })), false);
  queue.add(uploadRecord({ ownerId: "11" }));
  await queue.flush(true);
  assert.equal(batches[1].results.length, 1);
  assert.equal(queue.size(), 0);
});

test("queue retains failed batch for manual retry", async () => {
  let failing = true;
  const queue = createTruckUploadQueue(async () => { if (failing) throw new Error("offline"); });
  for (let i = 1; i <= 10; i++) queue.add(uploadRecord({ ownerId: String(i) }));
  await assert.rejects(queue.flush(), /offline/);
  assert.equal(queue.size(), 10);
  failing = false;
  await queue.flush();
  assert.equal(queue.size(), 0);
});

test("detail close verifies disappearance and falls back when a close method does nothing", async () => {
  const detail = { node: {} };
  let visible = detail;
  let time = 0;
  const calls = [];
  await closeTruckDetailWithVerification(detail, {
    getDetail: () => visible, now: () => time, wait: async ms => { time += ms; }, timeoutMs: 160,
    candidates: [() => calls.push("noop"), () => { calls.push("button"); visible = null; }]
  });
  assert.deepEqual(calls, ["noop", "button"]);
});

test("detail remaining open is an explicit failure rather than permission to refresh", async () => {
  const detail = { node: {} };
  let time = 0;
  await assert.rejects(closeTruckDetailWithVerification(detail, {
    getDetail: () => detail, candidates: [() => {}], now: () => time,
    wait: async ms => { time += ms; }, timeoutMs: 160
  }), /詳細|상세창이 남아/);
});

test("detail close never closes a different newly opened modal", async () => {
  const detail = { node: {} };
  let clicks = 0;
  await assert.rejects(closeTruckDetailWithVerification(detail, {
    getDetail: () => ({ node: {} }), candidates: [() => clicks++]
  }), /다른 트럭 상세창/);
  assert.equal(clicks, 0);
});

function gameNode(name, children = [], types = []) {
  const node = { name, children, active: true, _components: types.map(type => ({ __classname__: type })) };
  children.forEach(child => { child.parent = node; });
  return node;
}

test("detail recognition follows the report hierarchy after controller name changes", () => {
  const truck = gameNode("trucknode", [gameNode("simpleReportNode", [gameNode("heroParent"), gameNode("armyParent")])]);
  const popup = gameNode("TruckInfoPopup", [gameNode("bg", [truck])]);
  const scene = gameNode("Home", [gameNode("TruckMainPanel"), popup]);
  const found = findTruckPanel(scene, "TruckInterceptPanelV1");
  assert.equal(found.node, popup);
  assert.equal(found.matchedBy, "report-structure");
  assert.equal(findTruckPanel(gameNode("Home", [gameNode("simpleReportNode", [gameNode("heroParent")])]), "TruckInterceptPanelV1"), null);
});

test("back button sibling to CONTENT is inside detail frame but main screen stays outside", () => {
  const detail = gameNode("TruckInterceptPanelV1");
  const frame = gameNode("UIFrameNone", [gameNode("HEADER", [gameNode("btn_back")]), gameNode("CONTENT", [detail])]);
  gameNode("PopLayer", [gameNode("UIFrameNone", [gameNode("CONTENT", [gameNode("TruckMainPanel")])]), frame]);
  assert.equal(truckDetailScope(detail), frame);
  assert.equal(isTruckDismissButton("btn_back", "onBackClick"), true);
  assert.equal(isTruckDismissButton("back", ""), true);
  assert.equal(isTruckDismissButton("btn_intercept", "onInterceptClick"), false);
  assert.equal(isTruckDismissButton("btn_detail", "onDetailClick"), false);
  assert.equal(isTruckDismissButton("btn_refresh", "onRefreshClick"), false);
});

test("a detail embedded in main never expands close scope to the main frame", () => {
  const detail = gameNode("TruckInterceptPanelV1");
  gameNode("UIFrameNone", [gameNode("TruckMainPanel", [detail])]);
  assert.equal(truckDetailScope(detail), detail);
});

test("new truck details are found after refresh even beyond the old 12000-node scene limit", () => {
  const world = gameNode("World", Array.from({ length: 10000 }, (_, i) => gameNode(`world-${i}`)));
  const main = gameNode("TruckMainPanel", Array.from({ length: 3500 }, (_, i) => gameNode(`cached-${i}`)), ["TruckMainPanel"]);
  const mainFrame = gameNode("UIFrameNone", [gameNode("CONTENT", [main])]);
  const popLayer = gameNode("PopLayer", [mainFrame]);
  const scene = gameNode("Home", [world, gameNode("UICanvas", [popLayer])]);
  assert.equal(findTruckPanel(scene, "TruckMainPanel").node, main);
  for (let cycle = 0; cycle < 3; cycle++) {
    const detail = gameNode("TruckInterceptPanelV1", [], ["TruckInterceptPanelV1"]);
    const frame = gameNode("UIFrameNone", [gameNode("CONTENT", [detail])]);
    frame.parent = popLayer;
    popLayer.children.push(frame);
    assert.equal(truckUiRoots(scene)[0], frame);
    assert.equal(findTruckPanel(scene, "TruckInterceptPanelV1").node, detail);
    frame.active = false;
    assert.equal(findTruckPanel(scene, "TruckInterceptPanelV1"), null);
  }
});

test("parsePower normalizes game power suffixes", () => {
  assert.equal(parsePower("8.26M"), 8_260_000);
  assert.equal(parsePower("12.5K"), 12_500);
  assert.equal(parsePower("1.2억"), 120_000_000);
  assert.equal(parsePower("S3800"), null);
});

test("buildTruckKey prefers stable ids and has a visual fallback", () => {
  assert.equal(buildTruckKey({ truckId: 99, ownerId: 3 }), "truck:99");
  assert.equal(buildTruckKey({ ownerId: 3, truckSlot: 2 }), "owner:3:2");
  assert.equal(
    buildTruckKey({ ownerServerId: 3800, nickname: "[CLX$]HerrRoed", power: 8_260_000, quality: "SSR" }),
    "visual:3800:[clx$]herrroed:8260000:SSR"
  );
});

test("extractFormations preserves the Cross TOP100 army schema", () => {
  const formations = extractFormations({
    formationList: [{
      formationId: 7,
      power: 8_260_000,
      heroList: [{ id: 11, level: 170 }],
      armyListNew: [
        { pos: 1, armyId: 103, armyNum: 16, hp: 5 },
        { pos: 2, armyId: 103, armyNum: 16, hp: 5 },
        { pos: 3, armyId: 204, armyNum: 16, hp: 5 }
      ]
    }]
  });
  assert.equal(formations.length, 1);
  assert.equal(formations[0].totalArmy, 48);
  assert.deepEqual(formations[0].armyById, { 103: 32, 204: 16 });
  assert.equal(formations[0].heroes[0].level, 170);
});

test("extractVisibleFormation keeps only hero and troop information", () => {
  const root = "TruckInterceptPanelV1/bg/trucknode/simpleReportNode/scrollView/view/content";
  const rows = [
    { text: "120레벨", path: `${root}/heroParent/TroopsHeadItem/normalNode/levelHero` },
    { text: "120레벨", path: `${root}/heroParent/TroopsHeadItem/normalNode/levelHero` },
    { text: "120레벨", path: `${root}/heroParent/TroopsHeadItem/normalNode/levelHero` },
    { text: "103레벨", path: `${root}/armyParent/TroopsHeadItem/levelArmy` },
    { text: "x20", path: `${root}/armyParent/TroopsHeadItem/num` },
    { text: "103레벨", path: `${root}/armyParent/TroopsHeadItem/levelArmy` },
    { text: "x19", path: `${root}/armyParent/TroopsHeadItem/num` }
  ];
  const formation = extractVisibleFormation(rows);
  assert.equal(formation.heroes.length, 3);
  assert.equal(formation.heroes[0].level, 120);
  assert.equal(formation.troops.length, 2);
  assert.equal(formation.totalArmy, 39);
  assert.deepEqual(formation.troops.map(row => row.count), [20, 19]);
});

