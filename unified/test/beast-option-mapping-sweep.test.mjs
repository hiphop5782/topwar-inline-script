import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/beast-option-mapping-sweep.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('    async function sweepBeastOptions('), source.indexOf('    const state =')), context);
function setup({frozen = false, stopAt = Infinity, conflict = false} = {}) {
    let index = 0, clock = 0, restored = false;
    const ids = ['101', '102', '103'];
    const options = {expectedIds: ids, now: () => clock, timeout: 1000,
        stopped: () => index >= stopAt, save: () => {}, delay: async ms => {clock += ms;},
        read: () => ({id: ids[index], ready: true, name: 'same species', cfgId: 1, configuration: {max_level: 100},
            mainOption: {id: 520000, kind: 'main', name: conflict && index === 1 ? 'conflict' : 'capacity', displayedValue: '+3'},
            baseOptions: []}),
        next: async () => {if (!frozen) index++;}, restore: async () => {restored = true; return {ok: true};}};
    return {options, restored: () => restored};
}
test('development sweep collects distinct IDs with the same species and exports mappings', async () => {
    const setupResult = setup();
    const result = await context.sweepBeastOptions(setupResult.options);
    assert.equal(result.complete, true);
    assert.equal(result.count, 3);
    assert.equal(result.optionNames['main:520000'], 'capacity');
    assert.equal(setupResult.restored(), true);
});
test('stalled arrows preserve partial data and fail instead of reporting completion', async () => {
    const result = await context.sweepBeastOptions(setup({frozen: true}).options);
    assert.equal(result.ok, false);
    assert.equal(result.samples.length, 1);
    assert.equal(result.missingIds.length, 2);
});
test('manual stop preserves samples and restores the initial screen', async () => {
    const setupResult = setup({stopAt: 1});
    const result = await context.sweepBeastOptions(setupResult.options);
    assert.equal(result.stopped, true);
    assert.equal(result.complete, false);
    assert.equal(setupResult.restored(), true);
});
test('conflicting option labels never produce a successful mapping', async () => {
    const result = await context.sweepBeastOptions(setup({conflict: true}).options);
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /충돌/);
});
