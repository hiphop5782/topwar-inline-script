import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
function setup(root) {
    function walk(node, visit) {visit(node); for (const child of node.children || []) walk(child, visit);}
    const context = vm.createContext({walk, nodePath: node => node.path || '/HeroDetailPopup2024/' + node.name,
        saleNodeIsVisiblyActive: node => node.active !== false,
        readNodeTextComponents: node => node.text ? [{type: 'cc.Label', text: node.text}] : [],
        parseNumberText: text => Number(text.replace(/\D/g, '')), componentName: c => c.name,
        gameButtonRows: () => [], describeGameButton: row => row, findHeroDetailRoot: () => root});
    let start = source.indexOf('    function heroDetailFieldEvidence(');
    vm.runInContext(source.slice(start, source.indexOf('    function readHeroDetailIdentity(', start)), context);
    start = source.indexOf('    function collectCurrentHeroSkills(');
    vm.runInContext(source.slice(start, source.indexOf('    function findHeroDetailButton(', start)), context);
    return context;
}
test('hero level lookup is independent of unrelated text limits and excludes inactive labels', () => {
    const root = {children: [...Array.from({length: 600}, () => ({name: 'other', text: '1'})),
        {name: 'heroLevelLabel', text: '100레벨'}, {name: 'heroLevelLabel', text: '120레벨', active: false}]};
    assert.equal(setup(root).readHeroDetailLevel(root).level, 100);
});
test('conflicting active level values stay unknown with evidence', () => {
    const root = {children: [{name: 'heroLevelLabel', text: '100레벨'}, {name: 'heroLevelLabel', text: '120레벨'}]};
    const result = setup(root).readHeroDetailLevel(root);
    assert.equal(result.level, null);
    assert.equal(result.candidates.length, 2);
});
test('missing or inactive skill panels remain unknown and record their structure', () => {
    const root = {name: 'HeroDetailPopup2024', children: [{name: 'HeroDetailSkillNode', active: false}]};
    const result = setup(root).collectCurrentHeroSkills();
    assert.equal(result.ok, false);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.diagnostics.nodes[0].visible, false);
});

test('each equipped skill retry restores the base tab and waits for its panel before reading', () => {
    const start = source.indexOf('const skillStep =');
    const end = source.indexOf('const skills =', start);
    const block = source.slice(start, end);
    assert.ok(block.indexOf("selectHeroDetailToggle('toggle1', options)") >= 0);
    assert.ok(block.indexOf("saleWaitForNode('HeroDetailSkillNode'") > block.indexOf("selectHeroDetailToggle('toggle1', options)"));
    assert.ok(block.indexOf('return collectCurrentHeroSkills()') > block.indexOf("saleWaitForNode('HeroDetailSkillNode'"));
    assert.match(block, /if \(!toggle\.ok\) return \{ok: false/);
});
