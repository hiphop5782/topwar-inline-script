import test from 'node:test';
import assert from 'node:assert/strict';
import { createStandaloneMap } from '../src/features/titan-map/standalone-adapter.js';
test('standalone enters world without installed scanner globals', async () => {
  let inWorld = false, clicks = 0;
  const button = { name:'btn_world', activeInHierarchy:true, children:[],
    getComponent:() => ({clickEvents:[{}]}) };
  const env = { Date, document:{}, setInterval:() => 1, clearInterval() {}, setTimeout:fn => { fn(); },
    cc:{ Button:class {}, Component:{EventHandler:{emitEvents(){ clicks++; inWorld = true; }}},
      js:{getClassName:()=>''}, director:{getScene:() => ({name:inWorld?'NWorldMap':'Home',
        children:[inWorld?{name:'NWorldMapUI',children:[]}:button]})} } };
  const api = createStandaloneMap(env); api.on();
  await new Promise(resolve => setImmediate(resolve));
  api.tick(); assert.equal(clicks,1); assert.equal(api.state().enabled,true);
  assert.equal(env.TOPWAR,undefined); assert.equal(env.TOPWAR_NAV,undefined); api.off();
});
test('OFF prevents queued standalone world movement', async () => {
  let clicks = 0;
  const env = { Date, document:{}, setInterval:()=>1, clearInterval(){}, setTimeout,
    cc:{js:{getClassName:()=>''}, director:{getScene:()=>({name:'Home',children:[]})},
      Component:{EventHandler:{emitEvents(){clicks++;}}}} };
  const api = createStandaloneMap(env); api.on(); api.off();
  await new Promise(resolve => setImmediate(resolve)); assert.equal(clicks,0);
});
