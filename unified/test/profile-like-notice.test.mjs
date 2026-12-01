import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8');
function setup({present = true, closes = true, handler = 'close'} = {}) {
    let clock = 0;
    const calls = [];
    const rows = [
        {id: 'skip', name: 'skipToggle', enabled: true, supported: true, path: '/ActivityPlayerLikePop/Effectnode/bg/Layout/skipToggle', events: [{handler: 'onSkipBtnClickCallback'}]},
        {id: 'profile', name: 'CLOSE', enabled: true, supported: true, path: '/UserInfoMainPanel/CLOSE', events: [{handler: 'close'}]},
        {id: 'confirm', name: 'Btnok', text: 'any language', enabled: true, supported: true,
            path: 'NWorldMap/UICanvas/PopLayer/UIFrameNone/CONTENT/ActivityPlayerLikePop/Effectnode/bg/Layout/Btnok', events: [{handler}]}
    ];
    const context = vm.createContext({disposed: false, Date: {now: () => clock},
        findActiveNodeByName: () => present ? {} : null,
        saleFindButtonRow: predicate => rows.find(predicate),
        pressGameButton: async id => {calls.push(id); if (closes) present = false; return {ok: true};},
        saleSleep: async ms => {clock += ms;}});
    const start = source.indexOf('    async function dismissProfileLikeNotice(');
    vm.runInContext(source.slice(start, source.indexOf('    async function openOwnProfile(', start)), context);
    return {context, calls};
}
test('like popup closes through its own confirm handler, regardless of label', async () => {
    const {context, calls} = setup();
    assert.equal((await context.dismissProfileLikeNotice()).dismissed, true);
    assert.deepEqual(calls, ['confirm']);
});
test('absent popup does not click anything', async () => {
    const {context, calls} = setup({present: false});
    assert.equal((await context.dismissProfileLikeNotice()).ok, true);
    assert.equal(calls.length, 0);
});
test('unknown callback does not fall back to profile close or skip toggle', async () => {
    const {context, calls} = setup({handler: 'unexpected'});
    assert.equal((await context.dismissProfileLikeNotice()).ok, false);
    assert.equal(calls.length, 0);
});
test('a dispatched callback is not success until popup disappears', async () => {
    const {context, calls} = setup({closes: false});
    assert.equal((await context.dismissProfileLikeNotice()).ok, false);
    assert.deepEqual(calls, ['confirm']);
});
