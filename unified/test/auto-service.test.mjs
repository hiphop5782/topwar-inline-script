import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/features/auto-service/service.js';

function setup(survey) {
  let now = 0, tick, busy = false;
  const tasks = ['a','b'].map(name => {
    const s = { enabled:false, idle:true, waiting:0, count:0, unconfirmed:0 };
    return { name, s, state:()=>({...s}), on:()=>s.enabled=true, off:()=>s.enabled=false };
  });
  const api = createService(tasks, ()=>busy, {
    Date:{now:()=>now}, setInterval(fn){ tick=fn; return 1; }, clearInterval(){}
  },survey);
  return {api, tasks, step(ms){ now+=ms; tick(); }, block(){busy=true;}};
}
test('receipt gates handover and next cycle respects delay',()=>{
  const {api,tasks,step}=setup();
  tasks[0].s.waiting=1;
  api.start(['a','b']);
  step(1000);
  assert.equal(api.state().active,'a');
  tasks[0].s.waiting=0;
  tasks[0].s.count++;
  step(250);
  assert.equal(api.state().results.a.confirmed,1);
  step(500);
  assert.ok(api.state().results.b);
  step(29999);
  assert.equal(tasks[0].s.enabled,false);
  tasks[0].s.idle=false;
  step(1);
  assert.equal(tasks[0].s.enabled,true);
});
for(const reason of ['stop','busy','timeout','unconfirmed']) test('halts on '+reason,()=>{
  const {api,tasks,step,block}=setup();
  tasks[0].s.idle=false;
  api.start(['a','b']);
  if(reason==='stop') api.stop();
  if(reason==='busy') block();
  if(reason==='unconfirmed') tasks[0].s.unconfirmed++;
  step(reason==='timeout'?120000:250);
  assert.equal(api.state().enabled,false);
  assert.ok(tasks.every(t=>!t.s.enabled));
});
const settle = () => new Promise(resolve=>setImmediate(resolve));
test('ON without tasks surveys once and stays enabled',async()=>{
  let calls=0;
  const {api,step}=setup(async()=>{calls++});
  api.start();
  await settle();
  step(30000);
  assert.equal(calls,1);
  assert.ok(api.state().enabled);
  assert.equal(api.state().active,undefined);
});
test('failed survey prevents task execution',async()=>{
  const {api,step}=setup(async()=>{throw Error('uid')});
  api.start(['a']);
  await settle();
  step(30000);
  assert.match(api.state().message,/uid/);
  assert.equal(api.state().enabled,false);
  assert.deepEqual(api.state().results,{});
});
test('OFF aborts pending inspection and prevents late starts',async()=>{
  let finish, signal;
  const {api,step}=setup(s=>{signal=s;return new Promise(r=>finish=r)});
  api.start(['a']);
  await settle();
  api.stop();
  assert.ok(signal.aborted);
  finish();
  await settle();
  step(30000);
  assert.deepEqual(api.state().results,{});
});
test('requires completed inspection before selected action',async()=>{
  const {api,step,tasks}=setup(async()=>{});
  tasks[0].s.idle=false;
  api.start(['a']);
  assert.equal(tasks[0].s.enabled,false);
  await settle();
  step(1000);
  assert.equal(tasks[0].s.enabled,true);
});
test('priority follows configured order, never overlaps, repeats after 30 seconds',()=>{
  const order=['지도먹기','상자먹기','초능력 광맥','도시 보상'];
  let time=0, tick, active=null;
  const calls=[];
  const tasks=order.map(name=>({name,
    on(options){assert.equal(active,null);assert.ok(options.sequential);active=name;calls.push(name);},
    off(){assert.equal(active,name);active=null;},
    state:()=>({enabled:active===name,count:0,unconfirmed:0,waiting:0,idle:true})
  }));
  const service=createService(tasks,()=>false,{Date:{now:()=>time},setInterval(fn){tick=fn;return 1},clearInterval(){}});
  service.start([...order].reverse());
  for(let i=0;i<3;i++){time+=500;tick();}
  assert.deepEqual(calls,order);
  time+=30000;tick();assert.equal(calls[4],order[0]);service.stop();
});

test('single run turns OFF after last confirmation and does not restart after 30s',()=>{
  const {api,tasks,step}=setup();
  const s=tasks[0].s;
  s.waiting=1;
  api.start(['a'],{runOnce:true});
  assert.equal(api.state().enabled,true);
  s.waiting=0;
  s.count++;
  s.message='done';
  step(250);
  assert.equal(api.state().enabled,false);
  assert.equal(s.enabled,false);
  assert.equal(api.state().results.a.confirmed,1);
  step(31000);
  assert.equal(api.state().enabled,false);
  assert.equal(s.enabled,false);
  api.start(['a','b']);
  step(500);
  assert.ok(api.state().results.b);
  assert.equal(api.state().enabled,true);
});
