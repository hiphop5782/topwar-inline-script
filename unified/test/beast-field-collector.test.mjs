import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/beast-field-collector.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('    function snapshotBeastFields('), source.indexOf('    const result = {version:')), context);
function fields(total = 18) {
    return [1, 2, 3, 4, 5].map(id => ({id, cfg: {unlock_condition: id === 4 ? 40 : id === 5 ? 150 : 0},
        holes: [{id, lv: id === 1 ? total - 2 : 1, beastId: '4407249289279516170', cfg: {},
            getUpgradeAttr: () => [{condition: 1, enhanceid: 2, value: 6000000}], getBeastAttr: () => []}]}));
}
test('only first three field slot levels count; locked defaults are excluded and long IDs stay strings', () => {
    const data = fields(); data[3].holes[0].lv = 100;
    const result = context.snapshotBeastFields(data);
    assert.equal(result.frontThreeLevelTotal, 18);
    assert.equal(result.fields[3].unlockStatus, 'LOCKED');
    assert.equal(result.fields[3].slots.length, 0);
    assert.equal(result.fields[0].slots[0].beastId, '4407249289279516170');
    assert.equal(result.qualityOk, true);
});
test('field unlock is recalculated from the first three level totals at each threshold', () => {
    for (const [total, fourth, fifth] of [[39, false, false], [40, true, false], [149, true, false], [150, true, true]]) {
        const result = context.snapshotBeastFields(fields(total));
        assert.equal(result.fields[3].levelRequirementMet, fourth);
        assert.equal(result.fields[4].levelRequirementMet, fifth);
        assert.equal(result.fields[3].unlockStatus, fourth ? 'OPEN' : 'LOCKED');
        assert.equal(result.fields[4].unlockStatus, fifth ? 'OPEN' : 'LOCKED');
    }
});
test('missing required fields and invalid levels fail collection', () => {
    assert.equal(context.snapshotBeastFields(fields().filter(field => field.id !== 2)).ok, false);
    const data = fields(); data[0].holes[0].lv = NaN;
    assert.equal(context.snapshotBeastFields(data).ok, false);
});

test('stale previous-area rows cannot determine the new area activation', () => {
    const field = {slots: [6, 7, 8, 9, 10, 11, 12].map(id => ({id,
        upgradeAttributes: [{}], beastAttributes: [], activationStatus: 'UNKNOWN', activationEvidence: {}}))};
    const stale = [1, 2, 3, 4, 5].map(id => ({id, signActive: true}));
    assert.equal(context.applyBeastSlotPresentation(field, stale), false);
    assert.ok(field.slots.every(slot => slot.activationStatus === 'UNKNOWN'));
    const current = [...field.slots].reverse().map(slot => ({id: slot.id, signActive: slot.id !== 8, presentation: []}));
    assert.equal(context.applyBeastSlotPresentation(field, current), true);
    assert.equal(field.slots.find(slot => slot.id === 8).activationStatus, 'INACTIVE');
    assert.equal(field.slots.find(slot => slot.id === 6).activationStatus, 'ACTIVE');
});
test('duplicate slot IDs cannot produce a successful activation mapping', () => {
    const field = {slots: [{id: 1, upgradeAttributes: [{}], beastAttributes: [], activationEvidence: {}}]};
    assert.equal(context.applyBeastSlotPresentation(field, [{id: 1, signActive: true}, {id: 1, signActive: false}]), false);
});
