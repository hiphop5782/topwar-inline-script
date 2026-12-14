import test from 'node:test';
import assert from 'node:assert/strict';
import { createStandaloneMap } from '../src/features/titan-map/standalone-adapter.js';
function fixture() {
  let inWorld = false, closes = 0;
  const env = { Date, document:{}, setInterval:()=>1, clearInterval(){},
    cc:{js:{getClassName:()=>''},director:{getScene:()=>({name:inWorld?'NWorldMap':'Home',children:[
      {name:inWorld?'NWorldMapUI':'base',_components:[{ownerDialogFrame:{},close(){closes++;}}],children:[]}
    ]})}} };
  return { api:createStandaloneMap(env), enter(){inWorld=true;}, leave(){inWorld=false;}, closes:()=>closes };
}
test('standalone refuses ON outside world without closing windows or navigating', () => {
  const f = fixture(); f.api.on();
  assert.equal(f.api.state().enabled,false); assert.match(f.api.state().message,/월드 화면/);
  assert.equal(f.closes(),0);
});
test('standalone runs in world and turns OFF after leaving world', async () => {
  const f = fixture(); f.enter(); f.api.on();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.api.state().enabled,true);
  f.leave(); f.api.tick(); assert.equal(f.api.state().enabled,false); assert.equal(f.closes(),0);
});
