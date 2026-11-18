import test from "node:test";
import assert from "node:assert/strict";
import { buildTruckKey, extractFormations, extractVisibleFormation, parsePower } from "../src/features/trucks/scanner.js";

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

