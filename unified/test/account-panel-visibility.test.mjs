import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
const start = source.indexOf('    function saleNodeIsVisiblyActive(');
const end = source.indexOf('    async function saleWaitForNode(', start);
test('account panels remain visible under the observed inactive scene root', () => {
    const root = { active: false, activeInHierarchy: true };
    const parent = { active: true, activeInHierarchy: true, parent: root };
    const panel = { active: true, activeInHierarchy: true, parent };
    const context = { scene: () => root };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end), context);
    assert.equal(context.saleNodeIsVisiblyActive(panel), true);
    parent.active = false;
    assert.equal(context.saleNodeIsVisiblyActive(panel), false);
    parent.active = true;
    panel.activeInHierarchy = false;
    assert.equal(context.saleNodeIsVisiblyActive(panel), false);
    assert.equal(context.saleNodeIsVisiblyActive(null), false);
});
