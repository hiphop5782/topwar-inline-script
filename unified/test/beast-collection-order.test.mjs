import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/beast-collection.js', import.meta.url), 'utf8');
function setup(activeCount = 3, scopeComplete = true) {
    const context = vm.createContext({window: {}}); vm.runInContext(source, context);
    const api = context.window.TOPWAR_BEAST_COLLECTION, calls = []; let current = 1;
    const inventory = {ok: true, qualityOk: true, scope: {complete: scopeComplete}, items: [{id: '101'}]};
    const snapshot = () => ({ok: true, qualityOk: true, selectedFieldId: current, frontThreeLevelTotal: 18,
        fields: [1, 2, 3, 4, 5].map(id => ({id, unlockStatus: id <= activeCount ? 'OPEN' : 'LOCKED',
            slots: id <= activeCount ? [{id, beastId: '101', occupied: true}] : []}))});
    api.captureInventory = () => {calls.push('inventory'); return inventory;};
    api.captureFields = () => {calls.push('read:' + current); return snapshot();};
    api.linkFields = data => {calls.push('link'); return api.joinBeastSlots(inventory, data);};
    const options = {openInventory: async () => {calls.push('openInventory');}, openFields: async () => {calls.push('openFields');},
        visitField: async id => {calls.push('visit:' + id); current = id;}, closeFields: async () => {calls.push('close'); return {ok: true};}};
    return {api, calls, options};
}
test('inventory precedes field detection and open areas are visited in order before linking', async () => {
    const {api, calls, options} = setup(5);
    const result = await api.collectAccount(options);
    assert.equal(result.ok, true);
    assert.deepEqual(calls, ['openInventory', 'inventory', 'openFields', 'read:1', 'visit:1', 'read:1',
        'visit:2', 'read:2', 'visit:3', 'read:3', 'visit:4', 'read:4', 'visit:5', 'read:5', 'link', 'close']);
});
test('locked optional areas are not visited', async () => {
    const {api, calls, options} = setup(3);
    const result = await api.collectAccount(options);
    assert.equal(result.activeFieldCount, 3);
    assert.equal(calls.includes('visit:4'), false);
    assert.equal(calls.includes('visit:5'), false);
});
test('a filtered inventory cannot be reported as a full collection', async () => {
    const {api, calls, options} = setup(3, false);
    const result = await api.collectAccount(options);
    assert.equal(result.ok, false);
    assert.equal(calls.includes('openFields'), false);
});
test('field failures retain inventory and close the field panel', async () => {
    const {api, calls, options} = setup(3);
    options.visitField = async () => {throw new Error('failed');};
    const result = await api.collectAccount(options);
    assert.equal(result.ok, false);
    assert.equal(result.inventory.items.length, 1);
    assert.equal(calls.at(-1), 'close');
    assert.equal(calls.includes('link'), false);
});

test('confirmed activation warnings replace the initial unconfirmed snapshot', async () => {
    const {api, options} = setup(3); let selected = 1, reads = 0;
    options.visitField = async id => {selected = id;};
    api.captureFields = () => ({ok: true, qualityOk: false, selectedFieldId: selected,
        warnings: ++reads === 1 ? [1, 2, 3].map(fieldId => ({code: 'SLOT_ACTIVATION_UNCONFIRMED', fieldId})) : [],
        fields: [1, 2, 3, 4, 5].map(id => ({id, unlockStatus: id <= 3 ? 'OPEN' : 'LOCKED', slots: []}))});
    const result = await api.collectAccount(options);
    assert.equal(result.qualityOk, true);
    assert.equal(result.fieldWarnings.length, 0);
});
