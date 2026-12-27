import test from 'node:test';
import assert from 'node:assert/strict';
import {createMonitor,readMarch,recordCityReward} from '../src/features/auto-service/monitor.js';
const node = string => ({activeInHierarchy:true,_components:[{string}],children:[]});
test('march status uses visible labels, counts partial rows and skips duplicates',()=>{
  const cell = {_marchId:1,node:node('채집 중'),getMarchInfo:()=>({target_tx:12,target_ty:34})};
  const ui = {myMarchLabel:{string:'3/5'},cells:[cell,cell,{_marchId:2,node:node('사냥')}]};
  const s = readMarch(ui);
  for(const part of ['여유 2','채집 중','(12, 34)','사냥','상세 미확인 1']) assert.ok(s.includes(part));
  assert.match(readMarch(null),/대기/);
});
test('donation sample survives panel close and ignores reward targets',()=>{
  let scene=node('기부 보상 목표 1/10');
  const m=createMonitor({cc:{director:{getScene:()=>scene}}},[]);
  const donation=()=>m.read().rows.get('기부 현황 · 화면 기록');
  assert.match(donation(),/대기/);
  scene=node('오늘 기부 3/10');
  assert.match(donation(),/3\/10/);
  scene=null;
  assert.match(donation(),/3\/10/);
});
test('city receipts are unique and additional providers can detach',()=>{
  const m=createMonitor({},[]);
  recordCityReward('same'); recordCityReward('same');
  const remove=m.register('extra',()=>42);
  assert.equal(m.read().rows.get('extra'),'42');
  remove();
  assert.ok(!m.read().rows.has('extra'));
  assert.match(m.read().rows.get('보상 수령 현황 · 이번 접속'),/도시 보상  1건/);
});
test('world inspection precedes profile',async()=>{
  const scene=node('');
  scene._components.push({myMarchLabel:{string:'0/5'}});
  const calls=[];
  const nav={
    inspectAccountBasicInfo(){calls.push('inspect');return {account:{uid:'123',nickname:'KID',server:3222}}},
    closeOwnProfile(){calls.push('close');return {ok:true}},
    goto(name){calls.push(name);return {ok:true}}
  };
  const m=createMonitor({cc:{director:{getScene:()=>scene}},TOPWAR_NAV:nav},[]);
  await m.survey(new AbortController().signal,()=>{});
  assert.deepEqual(calls,['WORLD','inspect','close']);
  assert.match(m.read().rows.get('현재 계정'),/KID · S3222 · UID 123/);
});
test('default scanner without characterTools reads world then own profile and closes it',async()=>{
  const scene=node('');
  scene._components.push({myMarchLabel:{string:'0/6'}});
  const root={...node(''),name:'UserInfoMainPanel'};
  function field(path,value){
    let parent=root;
    for(const name of path.split('/')){
      const next={...node(''),parent,name};
      parent.children.push(next);parent=next;
    }
    parent._components[0].string=value;
  }
  field('NameLayout/LabName','KID');
  field('desNode/idNode/value','123456789');
  field('desNode/serverNode/value','S3222');
  const calls=[];
  const nav={
    goto(name){calls.push(name);return {ok:true}},
    openOwnProfile(){calls.push('open');return {ok:true}},
    findProfileRoot:()=>root,
    closeOwnProfile(){calls.push('close');return {ok:true}}
  };
  const m=createMonitor({cc:{director:{getScene:()=>scene}},TOPWAR_NAV:nav},[]);
  await m.survey(new AbortController().signal,()=>{});
  assert.deepEqual(calls,['WORLD','open','close']);
  assert.match(m.read().rows.get('현재 계정'),/KID · S3222 · UID 123456789/);
  assert.equal(m.marchSnapshot().capacity,6);
});
test('infer activity from matching fields, never from the extra slot expiry',()=>{
  const show=(info,word='4일')=>readMarch({myMarchLabel:{string:'1/7'},cells:[
    {_marchId:1,node:node(word),getMarchInfo:()=>info}
  ]},[],1798381866);
  const m={marchType:26,marchState:5,gatherStartTime:1798375503,gatherSpeed:0.04161,returnStartTime:1798411192};
  assert.match(show(m),/채집 중 · 08:08:46/);
  assert.match(show({...m,returnStartTime:1798410980}),/08:05:14/);
  assert.match(show({marchType:42,marchState:13,autoHunt:1,ctnTime:1798381882}),/자동 사냥 · 00:00:16/);
  assert.doesNotMatch(show({marchType:42,marchState:13}),/자동 사냥/);
  assert.doesNotMatch(show({...m,gatherSpeed:0}),/채집 중/);
  assert.match(show({...m,returnStartTime:1798381865,returnArriveTime:1798381896}),/귀환 중 · 00:00:30/);
});
