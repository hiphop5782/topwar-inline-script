import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/result-export.js',import.meta.url),'utf8');
function load(){const window={};vm.runInNewContext(source,{window,TextEncoder,setTimeout});return window.TOPWAR_RESULT_EXPORT;}
test('incremental JSON preserves escaped strings, surrogate boundaries, arrays and omitted fields',()=>{
    const api=load(),data={huge:'x'.repeat(4095)+'😀\n"\\',items:[1,undefined,null],omit:undefined};
    assert.deepEqual(JSON.parse([...api.tokens(data)].join('')),JSON.parse(JSON.stringify(data)));
});
test('summary is bounded even with large nested diagnostic and inventory data',()=>{
    const api=load(),data={ok:false,items:Array.from({length:5000},()=>({name:'x'.repeat(20000),diagnostics:{huge:'y'.repeat(30000)}}))};
    const text=JSON.stringify(api.summary(data));assert.ok(text.length<20000);assert.equal(data.items.length,5000);
});
test('large result streams chunks into file without building a single full string',async()=>{
    const api=load();let largest=0,closed=false,bytes=0;
    const r=await api.save({data:'x'.repeat(200000)},{picker:async()=>({createWritable:async()=>({write:async chunk=>{largest=Math.max(largest,chunk.length);bytes+=chunk.length;},close:async()=>{closed=true;}})})});
    assert.equal(r.ok,true);assert.equal(r.method,'stream');assert.ok(largest<75000);assert.equal(bytes,200011);assert.equal(closed,true);
});
test('circular result aborts file rather than reporting successful download',async()=>{
    const api=load(),data={};data.self=data;let aborted=false;
    await assert.rejects(api.save(data,{picker:async()=>({createWritable:async()=>({write:async()=>{},abort:async()=>{aborted=true;}})})}),/순환/);
    assert.equal(aborted,true);
});
test('summary keeps automatically captured reward close evidence',()=>{
    const api=load(),findings=[{panel:'rewardOutPanel',components:[{methods:{onTouchEnd:'function(){this.close();}'}}]}];
    const result=api.summary({ok:false,popupFindings:findings});
    assert.equal(result.popupFindings[0].components[0].methods.onTouchEnd,findings[0].components[0].methods.onTouchEnd);
});
