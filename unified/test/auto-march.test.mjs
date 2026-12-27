import test from 'node:test';
import assert from 'node:assert/strict';
import {captureMarch, diagnosticText, marchFields} from '../src/features/auto-service/march-diagnostic.js';

test('match UI to own and world records; keep raw conflicts without reading strangers',()=>{
  const id='987654321012345678';
  const world={model:{myMarch:new Map([[id,{}],[42,{gatherAmount:50}]])},
    marches:new Map([[id,{state:8}],[42,{marchType:5}],[64,{target_tx:999}]])};
  const env={TOPWAR:{mapCtrl:()=>({getWorldMapDataInstance:()=>world})}};
  const cell={_marchId:id,node:{activeInHierarchy:true,_components:[{string:'채집 중'},{spriteFrame:{name:'oil'}}]},
    getMarchInfo:()=>({state:2,target_tx:10,heroList:[{id:123}],duration:5})};
  const snap=captureMarch(env,{myMarchLabel:{string:'2/6'},cells:[cell,cell]});
  assert.equal(snap.missing,0);
  assert.deepEqual(snap.rows.map(r=>r.id),[id,'42']);
  const s=diagnosticText(snap);
  for(const v of ['채집 중','oil','cell.state = 2','world.state = 8','heroList.0.id = 123','own.gatherAmount = 50']) assert.ok(s.includes(v));
  assert.ok(!s.includes('999'));
});
test('partial loads are not idle and unavailable records remain unknown',()=>{
  assert.equal(captureMarch({},null),null);
  const ui={myMarchLabel:{string:'2/5'},cells:[{node:{activeInHierarchy:true},_marchId:1,getMarchInfo(){throw Error()}}]};
  assert.equal(captureMarch({},ui).missing,2);
  ui.myMarchLabel.string='0/5';
  assert.deepEqual(captureMarch({},ui).rows,[]);
});
test('does not call getters or serialize unrelated fields and cycles',()=>{
  let accessed=false;
  const m={status:0,targetUid:123,playerName:'a',authToken:'abc',get marchType(){accessed=true;return 7}};
  m.data=m;
  assert.deepEqual({...marchFields(m)},{status:0});
  assert.equal(accessed,false);
});
