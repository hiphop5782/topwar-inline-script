import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
const start=source.indexOf('    function resolveAccountBasicInfo(');
const context=vm.createContext({});
vm.runInContext(source.slice(start,source.indexOf('    async function inspectAccountBasicInfo(',start)),context);
const row=(path,text,type='cc.Label')=>({path,text,type});
const rows=[row('/NameLayout/LabName','테스트'),row('/desNode/idNode/value','7640625384138'),row('/desNode/serverNode/value','S3223'),
    row('/desNode/levelNode/value','100'),row('/desNode/powerNode/value','56,153,971'),
    row('/titleBg1/NewNode/powerNode/value','56,153,971'),row('/desNode/armyPowerNode/value','1.6hh')];
test('basic account values use observed paths and preserve account power separately from unit power',()=>{
    const result=context.resolveAccountBasicInfo([...rows,row('/vip/level','VIP 12')]);
    assert.equal(result.nickname,'테스트');assert.equal(result.server,3223);
    assert.equal(result.uid,'7640625384138');
    assert.equal(result.level,100);assert.equal(result.power,56153971);assert.equal(result.vip,12);
    assert.equal(result.missingFields.length,0);
});
test('VIP sprites and component fields can supply a known level, including zero',()=>{
    assert.equal(context.resolveAccountBasicInfo([...rows,row('/vip','15','vip-sprite')]).vip,15);
    assert.equal(context.resolveAccountBasicInfo([...rows,row('/user','0','vip-field:_vipLevel')]).vip,0);
});
test('missing or conflicting VIP evidence remains unresolved',()=>{
    assert.equal(context.resolveAccountBasicInfo(rows).vip,null);
    assert.equal(context.resolveAccountBasicInfo([...rows,row('/vip','12'),row('/vip','13')]).vip,null);
});
