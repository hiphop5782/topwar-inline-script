import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    async function collectTitanSweep(');
const end = source.indexOf('    function awakenEffectTexts(', start);
function setup(ids, { failed = false, frozen = false, bounded = false, initial = 0 } = {}) {
    let index = initial, clock = 0;
    const context = { disposed: false, window: {},
        Date: class extends Date { static now() { return clock; } },
        readTitanScanIdentity: () => ids.length ? ({ heroId: ids[index], name: String(ids[index]), signature: String(ids[index]) }) : null,
        collectCurrentHeroTitan: async options => {
            assert.equal(options.keepPanelOpen, true);
            return { ok: !failed, equippedCount: 6, slots: Array(6).fill({ ok: true }) };
        },
        saleFindButtonRow: predicate => {
            const rows = ['right', 'left'].map(direction => ({ id: direction, enabled: true, supported: true,
                path: '/HeroEquipWearPanel/wearNode/namenode/' + direction + 'Btn',
                events: [{handler: direction === 'right' ? 'onChangeHeroNextBtnClick' : 'onChangeHeroPreBtnClick'}] }));
            return rows.find(predicate);
        },
        pressGameButton: async id => {
            if (!frozen) {
                const next = index + (id === 'left' ? -1 : 1);
                index = bounded ? Math.max(0, Math.min(ids.length - 1, next)) : (next + ids.length) % ids.length;
            }
            return { ok: true };
        },
        saleSleep: async ms => { clock += ms; }
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end), context);
    return context;
}
test('Titan sweep visits all switchable heroes once and completes at the starting hero', async () => {
    const context = setup([145, 174, 169]);
    const result = await context.collectTitanSweep();
    assert.equal(result.ok, true);
    assert.equal(result.count, 3);
    assert.equal(result.equippedHeroCount, 3);
    assert.equal(context.readTitanScanIdentity().heroId, 145);
    assert.equal(context.window.TOPWAR_TITAN_SCAN_DATA, result);
});
test('Titan sweep retains partial data when slot collection fails', async () => {
    const result = await setup([145, 174], { failed: true }).collectTitanSweep();
    assert.equal(result.ok, false);
    assert.equal(result.count, 1);
});
test('Titan sweep does not report a stalled arrow as a completed cycle', async () => {
    const result = await setup([145, 174], { frozen: true }).collectTitanSweep();
    assert.equal(result.complete, false);
    assert.match(result.reason, /시간 초과/);
});
test('Titan sweep requires the equipment screen', async () => {
    const result = await setup([]).collectTitanSweep();
    assert.equal(result.ok, false);
    assert.match(result.reason, /먼저/);
});

test('bounded hero arrows scan both sides from a middle hero without duplicate equipment reads', async () => {
    const result = await setup([169, 174, 145, 101], {bounded: true, initial: 2}).collectTitanSweep({switchTimeout: 1000});
    assert.equal(result.complete, true);
    assert.equal(result.count, 4);
    assert.equal(new Set(result.items.map(row => row.heroId)).size, 4);
    assert.equal(result.boundaries.length, 2);
});

test('an incomplete expected hero set cannot pass as a completed Titan scan', async () => {
    const result = await setup([145, 174]).collectTitanSweep({expectedHeroIds: [145, 174, 169]});
    assert.equal(result.complete, false);
    assert.equal(result.ok, false);
    assert.match(result.reason, /169/);
});

test('account collection opens Titan once, runs one sweep and closes equipment panels', async () => {
    const calls = [];
    const active = new Set();
    const context = {
        findActiveNodeByName: name => active.has(name) ? {} : null,
        findHeroDetailButton: () => ({id: 'equipment'}),
        pressGameButton: async id => { calls.push(id); active.add('HeroEquipWearPanel'); return {ok: true}; },
        saleWaitForNode: async () => ({}),
        collectTitanSweep: async options => {
            calls.push('sweep'); options.onProgress({count: 1});
            return {ok: true, complete: true, items: [{heroId: 145}]};
        },
        closeSalePanelByName: async name => { calls.push(name); active.delete(name); }
    };
    vm.createContext(context);
    const start = source.indexOf('    async function collectAccountTitanSweep(');
    const end = source.indexOf('    function awakenEffectTexts(', start);
    vm.runInContext(source.slice(start, end), context);
    const progress = [];
    const result = await context.collectAccountTitanSweep({onProgress: (...args) => progress.push(args)});
    assert.equal(result.complete, true);
    assert.deepEqual(calls, ['equipment', 'sweep', 'HeroEquipWearPanel']);
    assert.equal(progress[0][0], 'equipment');
});

for (const succeeds of [true, false]) test(`account Titan fallback verifies missing heroes and preserves failure (${succeeds})`, async () => {
    const active = new Set(['HeroEquipWearPanel']);
    const checked = [];
    const context = {
        findActiveNodeByName: name => active.has(name) ? {} : null,
        collectTitanSweep: async () => ({ok: false, complete: false, completion: 'BOTH_DIRECTION_LIMITS',
            missingHeroIds: [239, 240, 241], items: [{heroId: 145, ok: true, equippedCount: 6}]}),
        closeSalePanelByName: async name => active.delete(name),
        openHeroFromListItem: async hero => {checked.push(hero.heroIdCandidate); return {ok: true};},
        collectCurrentHeroTitan: async options => {
            assert.equal(options.expectedHeroId, checked.at(-1));
            return {ok: succeeds, available: succeeds ? false : null, unknown: !succeeds, slots: []};
        }
    };
    vm.createContext(context);
    const start = source.indexOf('    async function collectAccountTitanSweep(');
    vm.runInContext(source.slice(start, source.indexOf('    function awakenEffectTexts(', start)), context);
    const result = await context.collectAccountTitanSweep({fallbackHeroItems: [239,240,241].map(id => ({heroIdCandidate:id, name:String(id)}))});
    assert.deepEqual(checked, [239,240,241]);
    assert.equal(result.complete, succeeds);
    assert.equal(result.ok, succeeds);
    assert.equal(result.missingHeroIds.length, succeeds ? 0 : 3);
    assert.equal(result.count, 4);
});
