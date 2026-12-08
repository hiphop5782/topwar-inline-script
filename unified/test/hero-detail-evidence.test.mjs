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

test('visible skills are read before optional tab recovery and absent tabs retain original diagnostics', async () => {
    const start = source.lastIndexOf('const skillStep =', source.indexOf('${identity.name} 장착 스킬'));
    const block = source.slice(start, source.indexOf('const skills =', start));
    const callback = block.slice(block.indexOf('async () => {'), block.indexOf('                            },') + '                            }'.length).trim().replace(/,$/, '');
    let selected = 0;
    const good = {ok:true,items:[{level:7}]}, missing = {ok:false,reason:'HeroDetailSkillNode 없음'};
    const context = vm.createContext({collectCurrentHeroSkills:()=>good,
        selectHeroDetailToggle:async()=>{selected++;return {ok:false};}, options:{},skillReopened:false,base:{}});
    assert.equal(await vm.runInContext('('+callback+')()',context),good);
    assert.equal(selected,0);
    context.collectCurrentHeroSkills=()=>missing;
    assert.equal(await vm.runInContext('('+callback+')()',context),missing);
    assert.equal(selected,1);
});

test('missing skills reopen the same hero once and verify identity before reading',async()=>{
 const start=source.lastIndexOf('const skillStep =',source.indexOf('${identity.name} 장착 스킬'));
 const block=source.slice(start,source.indexOf('const skills =',start));
 const callback=block.slice(block.indexOf('async () => {'),block.indexOf('                            },')+'                            }'.length).trim();
 let reopened=0,reads=0;
 const good={ok:true},missing={ok:false,reason:'missing'};
 const ctx=vm.createContext({options:{},skillReopened:false,base:{heroIdCandidate:123},identity:{name:'target'},
  collectCurrentHeroSkills:()=>++reads===1?missing:good,selectHeroDetailToggle:async()=>({ok:false}),
  openHeroFromListItem:async hero=>{assert.equal(hero.heroIdCandidate,123);reopened++;return{ok:true};},
  readHeroDetailIdentity:()=>({name:'target'}),saleWaitForNode:async()=>({}),SALE_VISIBLE_STABLE_MS:100});
 assert.equal(await vm.runInContext('('+callback+')()',ctx),good);assert.equal(reopened,1);
 reads=0;assert.equal(await vm.runInContext('('+callback+')()',ctx),missing);assert.equal(reopened,1);
});
