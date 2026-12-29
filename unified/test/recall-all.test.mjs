import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecallAll} from '../src/features/auto-service/recall-all.js';

function fixture(){
  let time=100000, step, blocked=false;
  const calls=[];
  const env={Date:{now:()=>time},setInterval:fn=>{step=fn;return 1},clearInterval:()=>{step=()=>{}}};
  const ui={myMarchLabel:{string:'3/6'},cells:[1,2,3].map(id=>({
    node:{activeInHierarchy:true},_marchId:id,
    getMarchInfo:()=>id===2?{returnStartTime:99,returnArriveTime:300}:{},
    sendRecallMarchToServer(){calls.push(this._marchId)}
  }))};
  const api=createRecallAll(env,()=>[{_components:[ui]}],()=>blocked);
  return {env,ui,api,calls,tick(n=1){while(n--){time+=600;step()}},block(){blocked=true}};
}
test('recall by ID, wait for actual return and skip new deployments',async()=>{
  const f=fixture();await f.api.start();f.tick();
  assert.deepEqual(f.calls,[1]);
  f.ui.cells[0]._marchId=4;f.ui.cells.reverse();f.tick(6);
  assert.deepEqual(f.calls,[1,3]);
  assert.equal(f.api.state().returned,1);
  assert.equal(f.api.state().running,true);
  f.ui.cells=f.ui.cells.filter(c=>c._marchId===4);f.ui.myMarchLabel.string='1/6';f.tick(2);
  assert.equal(f.api.state().returned,3);assert.equal(f.api.state().running,false);
});
test('stop cancels navigation follow-up and later requests',async()=>{
  const f=fixture();let resolve;
  f.env.TOPWAR_NAV={goto:()=>new Promise(r=>resolve=r)};
  const p=f.api.start();f.api.stop();resolve({ok:true});await p;f.tick(5);
  assert.deepEqual(f.calls,[]);
  delete f.env.TOPWAR_NAV;await f.api.start();f.tick();f.block();f.tick(3);
  assert.deepEqual(f.calls,[1]);assert.equal(f.api.state().running,false);
});
test('incomplete list never reports success',async()=>{
  const f=fixture();f.ui.myMarchLabel.string='4/6';await f.api.start();f.tick(40);
  assert.deepEqual(f.calls,[]);assert.match(f.api.state().message,/실패/);
});
test('failed row does not block others or count as returned',async()=>{
  const f=fixture();f.ui.cells[0].sendRecallMarchToServer=()=>{throw Error()};
  await f.api.start();f.tick(510);assert.deepEqual(f.calls,[3]);
  assert.equal(f.api.state().returned,0);assert.match(f.api.state().message,/시간 초과/);
});
test('empty list',async()=>{
  const f=fixture();f.ui.cells=[];f.ui.myMarchLabel.string='0/6';await f.api.start();f.tick();
  assert.equal(f.api.state().running,false);assert.match(f.api.state().message,/없음/);
});
