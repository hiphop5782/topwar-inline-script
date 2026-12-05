import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('sale button becomes red stop, disables on request, and restores its original appearance',()=>{
    const source=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
    const start=source.indexOf('    function setSaleCollectButtonState(');
    const ctx=vm.createContext({});vm.runInContext(source.slice(start,source.indexOf('    function requestSaleStop()',start)),ctx);
    const button={style:{}};
    ctx.setSaleCollectButtonState(button,'running');assert.equal(button.textContent,'중지');assert.equal(button.disabled,false);assert.equal(button.style.backgroundColor,'#c62828');
    ctx.setSaleCollectButtonState(button,'stopping');assert.equal(button.textContent,'중지 요청됨');assert.equal(button.disabled,true);
    ctx.setSaleCollectButtonState(button,'idle');assert.equal(button.textContent,'판매 정보 수집');assert.equal(button.disabled,false);assert.equal(button.style.backgroundColor,'');
    assert.ok(!source.includes("saleToolButton('중지'"));
    assert.ok(source.includes('if(saleCollectRunning){requestSaleStop();return;}'));
});
