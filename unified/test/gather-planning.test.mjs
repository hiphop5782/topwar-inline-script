import test from 'node:test';
import assert from 'node:assert/strict';
import { readProfessionCell, parseClockSeconds, deploymentTiming, estimateTroopCount, planResourceTroops } from '../src/features/gather-facility/planning.js';

test('academy second-card titles distinguish MM, CE, and an unselected job', () => {
  assert.equal(readProfessionCell({ titleLabel: { string: '기계 전문가' } }).careerId, 72002);
  assert.equal(readProfessionCell({ titleLabel: { string: '전투 정예' } }).careerId, 72001);
  assert.equal(readProfessionCell({ titleLabel: { string: '직업 선택' } }), null);
});

test('recorded collection and marching values remain separate', () => {
  assert.equal(parseClockSeconds('예상 채집 시간: 09:49:20'), 35360);
  assert.equal(parseClockSeconds('09:99:20'), null);
  const value = deploymentTiming({ m_marchTime: 19,
    _marchBattleTipsComponent: { collectTimeLabel: { string: '예상 채집 시간: 09:49:20' } } }, null);
  assert.equal(value.gatherSeconds, 35360);
  assert.equal(value.marchSeconds, 19);
  assert.equal(value.gatherTimeSource, 'GAME_DISPLAY');
  assert.equal(value.estimatedReturnSeconds, null);
});

test('MM missing collection display uses an explicitly estimated ten hours', () => {
  const value = deploymentTiming({ m_marchTime: 19 }, { buildTime: { string: '00:26:40' } });
  assert.equal(value.gatherSeconds, 36000);
  assert.equal(value.gatherTimeSource, 'TEN_HOUR_LIFETIME_ESTIMATE');
  assert.equal(value.estimatedReturnSeconds, 37638);
});

test('minimum-troop estimate rounds upward and reports insufficient capacity', () => {
  const enough = estimateTroopCount({ currentCount: 100, measuredSeconds: 72000, maxCount: 109 });
  assert.equal(enough.count, 50);
  assert.equal(enough.applied, false);
  const limited = estimateTroopCount({ currentCount: 109, measuredSeconds: 35360, maxCount: 109 });
  assert.equal(limited.requestedCount, 111);
  assert.equal(limited.count, 109);
  assert.equal(limited.capacityLimited, true);
  assert.equal(estimateTroopCount({ currentCount: 10, measuredSeconds: 0, maxCount: 100 }), null);
});

test('oil, food and Odin use independent production and load coefficients', () => {
  const common = { maxTroops: 1000 };
  const oil = planResourceTroops({ ...common, resourceType: 5, productionPerHour: 100, loadFactor: 1, effectiveUnitLoad: 10 });
  const food = planResourceTroops({ ...common, resourceType: 7, productionPerHour: 80, loadFactor: 0.5, effectiveUnitLoad: 20 });
  const odin = planResourceTroops({ ...common, resourceType: 20, productionPerHour: 20, loadFactor: 25, effectiveUnitLoad: 10 });
  assert.deepEqual([oil.count, food.count, odin.count], [100, 20, 500]);
  assert.equal(oil.gatherSeconds, 36000);
  assert.equal(odin.applied, false);
});
test('unknown resource load factors never silently use a shared troop number', () => {
  const plan = planResourceTroops({ resourceType: 20, productionPerHour: 20, effectiveUnitLoad: 10, maxTroops: 100 });
  assert.equal(plan.valid, false);
  assert.equal(plan.applied, false);
});
