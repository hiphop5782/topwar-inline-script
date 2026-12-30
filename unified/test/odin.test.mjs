import test from 'node:test';
import assert from 'node:assert/strict';
import {facilityLog,fitPreset,bestFit,seconds,labeledTime} from '../src/features/gather-facility/odin.js';

test('901 only retains fresh 24 records and limits copy size',()=>{
  let now=0;
  const log=facilityLog(()=>now);
  log.capture({k:4,pointList:[{pointType:38,x:5,y:7},{pointType:24,x:0,y:1,r:{produce_type:20}}]});
  assert.equal(log.recent().length,1);
  assert.equal(log.recent()[0].type,20);
  log.capture({k:4,pointList:Array.from({length:80},(_,x)=>({x,y:7,pointType:24,data:'a'.repeat(5000)}))});
  assert.equal(log.recent().length,64);
  assert.ok(log.summary().length<4500);
  now+=120001;assert.equal(log.recent().length,0);
});
test('choose shortest duration strictly exceeding time left, skip late arrivals and missing times',()=>{
  assert.equal(seconds('1일 01:00:00'),90000);
  assert.equal(labeledTime(['행군시간:','00:02:00'],/^행군시간/),120);
  assert.equal(bestFit([{travel:70,collect:50},{travel:5,collect:80},{travel:1,collect:101}],100).travel,1);
  assert.equal(bestFit([{travel:99,collect:1},{travel:null,collect:100}],100),undefined);
});
test('preview and return to the closest troop preset before dispatch',async()=>{
  const panel={_PresetMarchNum:0,getBattleParams:()=>({armyListNew:[{armyNum:3}]}),
    presetMarchBtnList:[0,1,2].map(i=>({name:String(i),activeInHierarchy:true,getChildByName:()=>({i,activeInHierarchy:true})})),
    onPresetMarchBtnClick({target}){this._PresetMarchNum=target.i;}};
  const choice=await fitPreset(panel,600000,{now:()=>0,guard(){},wait:async()=>{},
    sample:()=>({travel:50,collect:[900,601,180][panel._PresetMarchNum]})});
  assert.equal(panel._PresetMarchNum,1);assert.equal(choice.collect,601);
});

test('travel cannot cover a short or equal gathering time, including beyond ten hours',()=>{
  for(const left of [3600,36000,43200]){
    const short=[{travel:120,collect:left-1},{travel:1,collect:left},{travel:1,collect:null}];
    assert.equal(bestFit(short,left),undefined);
    assert.equal(bestFit([...short,{travel:2,collect:left+1}],left).collect,left+1);
  }
});
