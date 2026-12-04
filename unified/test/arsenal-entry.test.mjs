import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    async function pressArsenalEntryButton(');
const end = source.indexOf('    async function inspectBuildingFeature(', start);
function setup(withButton = true) {
    const calls = [];
    const node = {path: '/HomeMap/BuildingNode/BuildingItem/BtnArmyEquipNew/posNode/btnNode'};
    const context = {disposed: false, isActive: () => true, nodePath: n => n.path,
        saleFindButtonRow: predicate => {
            const row = {id: 'actual-arsenal-button', enabled: true, supported: true, path: node.path, events: [{handler: 'onClick'}]};
            return predicate(row) ? row : null;
        },
        pressGameButton: async id => {calls.push(id); return {ok: true};},
        saleSleep: async () => {context.disposed = true;}
    };
    const building = {HoldingUp: () => calls.push('select-building'),
        getTaskGuideButton: key => {calls.push(key); return withButton ? node : null;},
        OnArmyEnhanceClick: () => {throw new Error('AI command center must not open');},
        arsenalClick: () => {throw new Error('Production must not run');}};
    vm.createContext(context); vm.runInContext(source.slice(start, end), context);
    return {calls, run: () => context.pressArsenalEntryButton(building)};
}
test('arsenal entry uses the verified task guide button and its registered event', async () => {
    const {calls, run} = setup(); const result = await run();
    assert.equal(result.buttonKey, 'BtnArmyEquipNew');
    assert.deepEqual(calls, ['select-building', 'BtnArmyEquipNew', 'actual-arsenal-button']);
});
test('missing arsenal button stops rather than guessing another building function', async () => {
    const {calls, run} = setup(false);
    await assert.rejects(run, /BtnArmyEquipNew 버튼 확인 실패/);
    assert.deepEqual(calls, ['select-building', 'BtnArmyEquipNew']);
});
