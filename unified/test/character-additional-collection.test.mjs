import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    async function collectAdditionalCharacterData(');
const end = source.indexOf('    async function collectCharacterSaleData(', start);

function setup({failBeasts = false, cleanupFailure = false} = {}) {
    const calls = [], events = [];
    let preparations = 0;
    const context = {
        prepareAccountBase: async () => {preparations++; return {ok: !(cleanupFailure && preparations === 2), reason: '창 닫기 실패'};},
        openAccountBuildingFeature: async () => {},
        collectAccountBeasts: async progress => {
            calls.push('beasts'); progress('2영역 조사');
            if (failBeasts) throw new Error('영역 확인 실패');
            return {ok: true, qualityOk: false, inventory: {count: 145}, activeFieldCount: 5};
        },
        window: {
            TOPWAR_ARSENAL_TEST: {run: async options => {
                calls.push('arsenal'); options.progress('해군 무기장비');
                return {ok: true, qualityOk: true, armies: [{}, {}, {}]};
            }},
            TOPWAR_FORMATION_COLLECTION: {collect: async options => {
                calls.push('formation'); options.progress('군진 특성');
                return {ok: true, qualityOk: false, formations: [{}, {}, {}], science: {items: Array(5).fill({})}, talents: {items: Array(50).fill({})}};
            }},
            TOPWAR_TROOP_SPEC_COLLECTION: {collect: async options => {
                calls.push('troopSpecs'); options.progress('부대2 해군 리포트 확인');
                assert.equal(options.merge,false);
                return {ok:true,qualityOk:true,items:[{ok:true},{ok:true},{ok:true}],skipped:Array(5).fill({})};
            }},
            TOPWAR_MARCH_RETURN_TO_WORLD: async () => ({ok:true,finalState:'WORLD'})
        }
    };
    vm.createContext(context); vm.runInContext(source.slice(start, end), context);
    return {calls, events, run: () => context.collectAdditionalCharacterData((key, status, detail) => events.push({key, status, detail}))};
}
test('integrated character survey collects all new features with per-stage live progress and cleanup', async () => {
    const {calls, events, run} = setup(); const data = await run();
    assert.deepEqual(calls, ['beasts', 'arsenal', 'formation', 'troopSpecs']);
    for (const key of calls) {
        assert.equal(data[key].ok, true);
        assert.equal(data[key].cleanup.ok, true);
        assert.equal(events.findLast(e => e.key === key).status, 'done');
    }
    assert.equal(data.beasts.qualityOk, false);
    assert.ok(events.some(e => e.detail?.displayText === '2영역 조사'));
    assert.ok(events.some(e => e.detail?.displayText === '해군 무기장비'));
    assert.ok(events.some(e => e.detail?.displayText === '군진 특성'));
    assert.ok(events.some(e => e.detail?.displayText === '부대2 해군 리포트 확인'));
    assert.equal(data.troopSpecs.cleanup.finalState,'WORLD');
});
test('one collector failure remains an error while subsequent collectors still run', async () => {
    const {calls, events, run} = setup({failBeasts: true}); const data = await run();
    assert.deepEqual(calls, ['beasts', 'arsenal', 'formation', 'troopSpecs']);
    assert.equal(data.beasts.ok, false);
    assert.match(data.beasts.errors[0].reason, /영역 확인 실패/);
    assert.equal(events.findLast(e => e.key === 'beasts').status, 'error');
    assert.equal(data.formation.ok, true);
});
test('successful capture is not reported successful when cleanup fails', async () => {
    const {events, run} = setup({cleanupFailure: true}); const data = await run();
    assert.equal(data.beasts.ok, false);
    assert.equal(data.beasts.qualityOk, false);
    assert.equal(data.beasts.errors[0].stage, 'cleanup');
    assert.equal(events.findLast(e => e.key === 'beasts').status, 'error');
});
