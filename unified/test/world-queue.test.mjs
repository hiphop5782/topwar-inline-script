import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldQueue,createAutomationLog} from '../src/features/auto-service/world-queue.js';

test('three enabled jobs share the world; pending confirmation keeps ownership',()=>{
  let time=0;
  const tasks=[0,1,2].map(()=>{const s={enabled:false,idle:false,waiting:0};
    return {on(){s.enabled=true;s.idle=false},off(){s.enabled=false},state:()=>s};});
  const q=createWorldQueue(tasks,()=>false,()=>time);
  q.controls.forEach(c=>c.on());
  assert.ok(q.controls.every(c=>c.state().enabled));
  const active=()=>tasks.map(t=>t.state().enabled);
  assert.deepEqual(active(),[true,false,false]);
  Object.assign(tasks[0].state(),{idle:true,waiting:1});q.tick();
  assert.deepEqual(active(),[true,false,false]);
  tasks[0].state().waiting=0;q.tick();
  assert.deepEqual(active(),[false,true,false]);
  tasks[1].state().idle=true;q.tick();
  assert.deepEqual(active(),[false,false,true]);
  tasks[2].state().idle=true;q.tick();
  assert.deepEqual(active(),[false,false,false]);
  time=6000;q.tick();assert.deepEqual(active(),[true,false,false]);
  q.stop('수동 조작');time+=90000;q.tick();
  assert.ok(!q.enabled());assert.deepEqual(active(),[false,false,false]);
});
test('logs only transitions and keeps 150 entries',()=>{
  const log=createAutomationLog();
  for(let i=0;i<180;i++){log.add('지도',String(i));log.add('지도',String(i));}
  const lines=log.text().split('\n');assert.equal(lines.length,150);
  assert.match(lines[0],/지도 · 30$/);assert.match(lines.at(-1),/지도 · 179$/);
});
