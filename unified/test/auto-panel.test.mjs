import test from 'node:test';
import assert from 'node:assert/strict';
import {servicePanel} from '../src/features/auto-service/panel.js';

test('one switch starts ordered checks before city rewards; expanding status leaves automation running',t=>{
  const listeners=[];
  const element=tag=>({tag,style:{},dataset:{},children:[],open:false,textContent:'',
    append(...items){this.children.push(...items)},setAttribute(){},contains(v){return v===this}});
  const fake={createElement:element,addEventListener(type,fn){if(type==='pointerdown')listeners.push(fn)}};
  let selected=[],enabled=false;
  const service={state:()=>({enabled,active:enabled?'지도먹기':null,message:'테스트',results:{}}),
    start(names){selected=names;enabled=true},stop(){enabled=false}};
  const env={document:fake,setInterval:()=>0,TOPWAR_AUTO_SERVICE:service,
    TOPWAR_VEIN_AUTO:{name:'초능력 광맥'},TOPWAR_CHARACTER_STATUS:{register(){}},
    TOPWAR_GIFT_BOX_AUTO:{},TOPWAR_TITAN_MAP_AUTO:{}};
  for(const [key,value] of Object.entries(env)){
    const old=globalThis[key];globalThis[key]=value;t.after(()=>{globalThis[key]=old});
  }
  const root=servicePanel({name:'도시 보상'});
  assert.deepEqual(root.children.map(x=>x.tag),['button','details']);
  const [toggle,details]=root.children;
  assert.equal(details.open,false);
  toggle.onclick();
  assert.deepEqual(selected,['지도먹기','상자먹기','초능력 광맥','메카 모함','채집','상점 미수령','도시 보상']);
  for(const fn of listeners)fn({type:'pointerdown',isTrusted:true,target:{closest:s=>s==='[data-automation-progress]'}});
  details.open=true;details.ontoggle();
  assert.equal(enabled,true);
  assert.equal(details.children[2].children[1].textContent,'진행 중');
  toggle.onclick();assert.equal(enabled,false);
});
