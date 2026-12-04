import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    function collectTitanOptionGroup(');
const context = vm.createContext({
    walk(node, visit) { visit(node); for (const child of node.children || []) this.walk(child, visit); },
    saleNodeIsVisiblyActive: node => node.active !== false,
    nodePath: node => node.path || '/randBuffNode/layout/buffitem',
    readNodeTextComponents: node => node.text ? [{type: 'cc.Label', text: node.text}] : []
});
// The walker is called as a plain function by the collector.
context.walk = function walk(node, visit) { visit(node); for (const child of node.children || []) walk(child, visit); };
vm.runInContext(source.slice(start, source.indexOf('    function collectTitanDetailData(', start)), context);
const buff = (name, value) => ({name: 'buffitem', children: [{name: 'buffdes', text: name}, {name: 'num1', text: value}]});

test('equipment keeps repeated names and identical values on separate sibling rows', () => {
    const result = context.collectTitanOptionGroup({children: [buff('공격', '15%'), buff('공격', '15%'), buff('감면', '3%')]}, 'randBuffNode');
    assert.equal(result.items.length, 3);
    assert.deepEqual(Array.from(result.names), ['공격', '공격', '감면']);
    assert.deepEqual(Array.from(result.values), ['15%', '15%', '3%']);
    assert.equal(result.qualityOk, true);
});
test('inactive options are omitted and incomplete or missing base options fail quality', () => {
    const hidden = buff('공격', '99%'); hidden.active = false;
    const result = context.collectTitanOptionGroup({children: [hidden, buff('', '3%')]}, 'randBuffNode');
    assert.equal(result.items.length, 1);
    assert.equal(result.qualityOk, false);
    assert.equal(context.collectTitanOptionGroup({}, 'basebuffNode').qualityOk, false);
});
test('missing details, unconfirmed skills and broken equipment pairing produce explicit issues', () => {
    const issues = context.auditHeroCollection([{name: '세라', detail: {level: null, power: 1}, skills: {ok: false, available: null}}],
        {items: [{name: '세라', slots: [{equipped: true, slot: 1, baseOptions: {names: ['공격'], values: ['1%']},
            randomOptions: {names: ['감면'], values: ['1%', '2%']}}]}]});
    assert.deepEqual(Array.from(issues, row => row.code), ['DETAIL_FIELD_MISSING', 'SKILLS_UNCONFIRMED', 'EQUIPMENT_OPTIONS_UNCONFIRMED']);
    assert.match(source, /const qualityOk = qualityIssues.length === 0/);
});
test('profile texts exclude inactive current-use labels', () => {
    const begin = source.indexOf('    function collectTexts(node,');
    const local = vm.createContext({walk: context.walk, cc: {Label: 'Label', RichText: 'RichText'}, saleNodeIsVisiblyActive: context.saleNodeIsVisiblyActive});
    vm.runInContext(source.slice(begin, source.indexOf('    function getText(', begin)), local);
    const label = (text, active = true) => ({active, getComponent: type => type === 'Label' ? {string: text} : null});
    const result = local.collectTexts({children: [label('기지'), label('현재 사용', false)]}, true);
    assert.deepEqual(Array.from(result), ['기지']);
});

function awakenedHero() {
    const prefix = '/HeroDetailPopup2024/HeroDetailUIMainCtrl/moveNode/';
    return {name: '세라', level: 120, skills: {ok: true, available: true}, detail: {
        level: null, power: 123, resolvedLevel: 120, levelSource: 'LIST', levelEvidence: [],
        levelDiagnostics: {nodes: [
            {path: prefix + 'bgAwaken', visible: true},
            {path: prefix + 'bgAwaken/lvAwaken', visible: true, texts: [{text: '20'}]},
            {path: prefix + 'bgnormal/Lvlayout/heroLevelLabel', visible: false, texts: [{text: '120레벨'}]}
        ]}
    }};
}
test('confirmed awakening display accepts separately sourced normal level', () => {
    const hero = awakenedHero();
    assert.equal(context.auditHeroCollection([hero], null).length, 0);
    const display = context.resolveHeroLevelDisplay(hero.detail);
    assert.equal(display.levelDisplayMode, 'AWAKENING');
    assert.equal(display.displayedAwakeningLevel, 20);
    assert.equal(hero.detail.resolvedLevel, 120);
    assert.equal(hero.detail.level, null);
});
test('awakening audit records collection failure restoration failure and lock contradictions', () => {
    const hero = awakenedHero();
    hero.awakening = {ok: false, reason: '화면 없음', skills: [
        {index: 1, ok: true, restore: {restored: false}},
        {index: 2, ok: true, unlocked: true, lockText: '30레벨 도달 시 해제'}
    ]};
    assert.deepEqual(Array.from(context.auditHeroCollection([hero], null), i => i.code), [
        'AWAKENING_UNCONFIRMED', 'AWAKENING_SKILL_UNCONFIRMED', 'AWAKENING_LOCK_CONFLICT'
    ]);
});
test('missing list level, inactive awakening display and conflicting evidence keep warnings', () => {
    const cases = [
        hero => {hero.detail.resolvedLevel = null;},
        hero => {hero.detail.levelDiagnostics.nodes[0].visible = false;},
        hero => {hero.detail.levelEvidence = [{value: 100}, {value: 120}];},
        hero => {hero.detail.levelDiagnostics.nodes[1].texts.push({text: '30'});},
        hero => {hero.level = 100;}
    ];
    for (const change of cases) {
        const hero = awakenedHero(); change(hero);
        assert.equal(context.auditHeroCollection([hero], null)[0].code, 'DETAIL_FIELD_MISSING');
    }
});
