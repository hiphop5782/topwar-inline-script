import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/march-preset-survey.js',import.meta.url),'utf8');
const start=source.indexOf('    function presetFullness('),end=source.indexOf('    function dialogs(',start);
const ctx=vm.createContext({}); vm.runInContext(source.slice(start,end),ctx);
const params={heroList:[332,338,334],formationV2:1002,armyListNew:[{pos:1,armyId:905103,armyNum:48},{pos:2,armyId:504661,armyNum:48}]};
test('fullness uses the current formation capacity rather than a fixed troop threshold',()=>{
    assert.equal(ctx.presetFullness(params,'96/96').full,true);
    assert.equal(ctx.presetFullness(params,'96/431').reason,'UNITS_NOT_FULL');
    assert.equal(ctx.presetFullness(params,'').full,null);
    assert.equal(ctx.presetFullness(params,'95/96').full,null);
});
test('formation reinforcement is counted separately and a full small formation stays eligible',()=>{
    const withExtra={...params,extraArmy:{armyId:905103,armyNum:40}};
    assert.equal(ctx.presetFullness(withExtra,'96/96').full,true);
    assert.equal(ctx.presetFullness(withExtra,'136/136').full,true);
    assert.equal(ctx.presetFullness({...params,armyListNew:[{pos:1,armyId:10102,armyNum:67}]},'67/405').full,false);
});
test('only exact hero order, unit positions/counts and formation match as duplicate',()=>{
    const fingerprint=ctx.presetFingerprint(params);
    assert.equal(fingerprint,ctx.presetFingerprint({...params,armyListNew:[...params.armyListNew].reverse()}));
    assert.notEqual(fingerprint,ctx.presetFingerprint({...params,formationV2:1001}));
    assert.notEqual(fingerprint,ctx.presetFingerprint({...params,heroList:[338,332,334]}));
    assert.notEqual(fingerprint,ctx.presetFingerprint({...params,extraArmy:{armyId:905103,armyNum:1}}));
});
