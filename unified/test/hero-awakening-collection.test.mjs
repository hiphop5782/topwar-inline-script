import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    function awakeningSlotPathMatches(');
const end = source.indexOf('    async function moveToNextHeroDetail(', start);
function setup({layout = 1, locks = [], missing = false, delayedRoot = false, closeFails = false, restoreFails = false} = {}) {
    let popup = false, waits = 0, inspections = 0;
    const toggles = [];
    const root = {name: 'HeroDetailAwaken'};
    const slots = Array.from({length: 4}, (_, i) => ({name: String(i), path: `/HeroDetailAwaken/MainNode/awakenedNode/Skillcontent${layout}/${i}`, index: i}));
    const context = {
        SALE_VISIBLE_STABLE_MS: 1,
        selectHeroDetailToggle: async name => {toggles.push(name); return {ok: true, available: true};},
        saleWaitForNode: async name => name === 'HeroAwakenSkillUpPop' ? (popup ? {} : null) : delayedRoot && waits++ === 0 ? null : root,
        saleFindNodes: (_root, predicate) => missing ? [] : slots.filter(predicate),
        nodePath: node => node.path,
        collectTextsUnderNode: node => node === root ? [{name: 'labAwakenLevel', path: '/MainNode/awakenedNode/labAwakenLevel', text: '40레벨'}] :
            [{name: 'labLevel', text: '10단계'}, ...(locks.includes(node.index) ? [{name: 'labLockLevel', text: '30레벨 도달 시 해제'}] : [])],
        saleTextBy: (rows, predicate) => rows.find(predicate)?.text || '',
        parseNumberText: text => Number(text.match(/\d+/)?.[0]),
        parseStageNumber: text => Number(text.match(/\d+/)?.[0]),
        findActiveNodeByName: name => name === 'HeroAwakenSkillUpPop' ? (popup ? {} : null) : root,
        closeSalePanelByName: async () => {if (!closeFails) popup = false; return {ok: !closeFails};},
        saleFindButtonRow: predicate => slots.map(s => ({id: s.index, path: s.path, enabled: true, supported: true, events: [{handler: 'onItemClick'}]})).find(predicate),
        pressGameButton: async () => {popup = true; return {ok: true};},
        inspectAwakenSkillData: async () => {inspections++; return {ok: true};},
        compactAwakenInspection: () => ({ok: !restoreFails, restore: {restored: !restoreFails}}),
        runCollectorStepWithRetries: async (_label, collect) => ({value: await collect(), attempts: []})
    };
    vm.createContext(context); vm.runInContext(source.slice(start, end), context);
    return {run: () => context.collectCurrentHeroAwakening(), toggles, inspections: () => inspections};
}
test('both observed awakening layouts collect four skills including Skillcontent2', async () => {
    for (const layout of [1, 2]) {
        const mock = setup({layout}); const result = await mock.run();
        assert.equal(result.ok, true); assert.equal(result.skills.length, 4); assert.equal(mock.inspections(), 4);
    }
});
test('locked slots do not open preview popups or masquerade as current learned skills', async () => {
    const mock = setup({locks: [2, 3]}); const result = await mock.run();
    assert.equal(result.ok, true); assert.equal(mock.inspections(), 2);
    for (const skill of result.skills.slice(2)) {
        assert.equal(skill.unlocked, false); assert.equal(skill.currentLevel, null); assert.equal(skill.currentStage, null);
    }
});
test('missing slot layout is a failure rather than four successful unavailable slots', async () => {
    const result = await setup({missing: true}).run();
    assert.equal(result.ok, false); assert.equal(result.skills.every(s => s.ok === false && s.unknown), true);
});
test('missing awakening root triggers a verified tab round trip', async () => {
    const mock = setup({delayedRoot: true}); const result = await mock.run();
    assert.equal(result.ok, true); assert.deepEqual(mock.toggles, ['toggle4', 'toggle1', 'toggle4']);
});
test('failed popup closure fails collection; confirmed closure repairs preview restoration', async () => {
    assert.equal((await setup({closeFails: true, restoreFails: true}).run()).ok, false);
    const recovered = await setup({restoreFails: true}).run();
    assert.equal(recovered.ok, true);
    assert.equal(recovered.skills.every(s => s.restore.restored === true), true);
});
