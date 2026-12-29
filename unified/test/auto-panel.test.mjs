import test from 'node:test';
import assert from 'node:assert/strict';
import {servicePanel} from '../src/features/auto-service/panel.js';

test('one switch starts ordered checks before city rewards; expanding status leaves automation running',t=>{
  const listeners=[];
  const element=tag=>({tag,style:{},dataset:{},children:[],open:false,textContent:'',
    append(...items){this.children.push(...items)},setAttribute(){},contains(v){return v===this}});
  const fake={createElement:element,addEventListener(type,fn){if(type==='pointerdown')listeners.push(fn)}};
  let selected=[],enabled=false,current='지도먹기';
  const service={state:()=>({enabled,active:enabled?current:null,message:'테스트',results:{}}),
    start(names){selected=names;enabled=true},stop(){enabled=false}};
  let idle=false;
  function mockTask(){
    let running=false;
    return {state:()=>({enabled:running,idle}),on(){running=true},off(){running=false}};
  }
  const gather=mockTask();
  const env={TOPWAR_GATHER_FACILITY:{state:()=>({running:gather.state().enabled,version:'0.3.38'}),start:gather.on,stop:gather.off},document:fake,setInterval:()=>0,TOPWAR_AUTO_SERVICE:service,
    TOPWAR_VEIN_AUTO:{...mockTask(),name:'초능력 광맥'},TOPWAR_CHARACTER_STATUS:{register(){}},
    TOPWAR_GIFT_BOX_AUTO:mockTask(),TOPWAR_TITAN_MAP_AUTO:mockTask()};
  for(const [key,value] of Object.entries(env)){
    const old=globalThis[key];globalThis[key]=value;t.after(()=>{globalThis[key]=old});
  }
  const root=servicePanel({name:'도시 보상'});
  assert.deepEqual(root.children.map(x=>x.tag),['button','details','details']);
  const [toggle,individual,details]=root.children;
  assert.match(toggle.textContent,/^올인원 자동화 \(\d+\.\d+\.\d+\)$/);
  const label=toggle.textContent;
  assert.equal(individual.open,false);
  const buttons=individual.children[1].children;
  assert.deepEqual(buttons.map(b=>b.textContent),['지도','상자','광맥','채집','레이더','길드지원']);
  const [caption,row]=individual.children[6].children;
  assert.equal(individual.children[5].children[0].type,'checkbox');
  assert.deepEqual(row.children.map(b=>b.textContent),['1','2','3','4','5','6','7','8','빠른']);
  assert.match(caption.textContent,/7번$/);
  row.children[7].onclick();assert.match(caption.textContent,/8번$/);
  row.children[8].onclick();assert.match(caption.textContent,/빠른 출전$/);
  assert.equal(row.children.filter(b=>b.style.background==='#167344').length,1);
  const recall=individual.children[3];
  assert.equal(recall.textContent,'일반 행군 전체 복귀');
  recall.onclick();
  assert.equal(recall.textContent,'복귀 중지');
  assert.equal(toggle.disabled,true);
  assert.equal(buttons[0].disabled,true);
  recall.onclick();
  assert.equal(toggle.disabled,false);
  const help=buttons[5];
  idle=true;
  for(const btn of buttons.slice(0,2)){
    btn.onclick();
    individual.ontoggle();
    assert.equal(btn.style.background,'#167344');
    assert.match(btn.title,/대기 중/);
    assert.equal(recall.disabled,false);
    recall.onclick();assert.equal(recall.textContent,'복귀 중지');
    recall.onclick();assert.equal(btn.style.background,'#167344');
    btn.onclick();
    assert.equal(btn.style.background,'#60646b');
  }
  idle=false;
  assert.equal(help.style.background,'#60646b');
  help.onclick();
  individual.ontoggle();
  assert.equal(help.style.background,'#167344');
  assert.equal(help.title,'길드지원 ON');
  help.onclick();
  assert.equal(help.style.background,'#60646b');
  help.onclick();
  assert.equal(toggle.disabled,false);
  buttons[0].onclick();
  assert.equal(buttons[0].style.background,'#167344');
  assert.equal(help.disabled,undefined);
  assert.equal(help.style.background,'#167344');
  buttons[0].onclick();
  assert.equal(help.style.background,'#167344');
  buttons[0].onclick();
  help.onclick();
  assert.equal(help.style.background,'#60646b');
  assert.equal(buttons[1].disabled,false);
  buttons[1].onclick();buttons[2].onclick();
  assert.ok(buttons.slice(0,3).every(b=>b.style.background==='#167344'));
  assert.equal(buttons[3].disabled,false);
  buttons[1].onclick();buttons[2].onclick();
  assert.equal(toggle.disabled,true);
  buttons[0].onclick();
  assert.equal(toggle.disabled,false);
  assert.equal(details.open,false);
  toggle.onclick();
  assert.ok(buttons.slice(0,4).every(b=>b.disabled));
  assert.equal(toggle.style.background,'#167344');
  assert.equal(toggle.textContent,label);
  for(const stage of [...selected,null]){
    current=stage;
    individual.ontoggle();
    assert.equal(help.style.background,'#60646b');
    assert.equal(buttons.filter(b=>b.style.background==='#167344').length,selected.slice(0,4).includes(stage)?1:0);
    buttons.slice(0,4).forEach((btn,index)=>{
      const live=stage===selected[index];
      assert.equal(btn.style.background,live?'#167344':'#60646b');
      if(live)assert.equal(btn.style.opacity,'1');
    });
  }
  current=selected[0];
  assert.match(help.title,/감시 중/);
  help.onclick();
  assert.equal(help.title,'길드지원 OFF');
  assert.equal(enabled,true);
  assert.deepEqual(selected,['지도먹기','상자먹기','초능력 광맥','채집','상점 미수령','도시 보상']);
  for(const fn of listeners)fn({type:'pointerdown',isTrusted:true,target:{closest:s=>s==='[data-automation-progress]'}});
  details.open=true;details.ontoggle();
  assert.equal(enabled,true);
  assert.match(details.children[1].textContent,/실행 · 지도먹기/);
  toggle.onclick();assert.equal(enabled,false);
  assert.equal(toggle.style.background,'#60646b');
  assert.equal(help.title,'길드지원 OFF');
  for(const next of [3,4]){
    idle=true;
    help.onclick();
    for(const btn of buttons.slice(0,3))btn.onclick();
    assert.ok(buttons.slice(0,3).every(b=>b.style.background==='#167344'));
    assert.equal(buttons[next].disabled,false);
    buttons[next].onclick();
    assert.equal(help.title,'길드지원 OFF');
    assert.ok(buttons.slice(0,3).every(b=>b.style.background==='#60646b'));
    if(next===3)assert.ok(gather.state().enabled);
    assert.equal(buttons[next].style.background,'#167344');
    buttons[next].onclick();
    individual.ontoggle();
    assert.ok(buttons.slice(0,3).every(b=>b.style.background==='#60646b'));
    idle=false;
  }
  const input=(isTrusted=true)=>listeners.forEach(fn=>fn({type:'pointerdown',isTrusted,target:{tagName:'CANVAS',closest:()=>null}}));
  for(const i of [0,1,2,3]){
    help.onclick();
    buttons[i].onclick();
    if(i===0){
      for(const fn of listeners)fn({type:'pointerdown',isTrusted:true,target:{tagName:'DIV',closest:()=>null}});
      assert.equal(env.TOPWAR_TITAN_MAP_AUTO.state().enabled,true);
      assert.match(individual.children[2].textContent,/ON/);
    }
    input(false);
    assert.equal(buttons[i].style.background,'#167344');
    input();
    assert.equal(help.title,'길드지원 OFF');
    assert.equal(env.TOPWAR_VEIN_AUTO.state().enabled,false);
    assert.equal(buttons[i].style.background,'#60646b');
  }
  help.onclick();
  input();
  assert.equal(help.title,'길드지원 OFF');
  toggle.onclick();
  input();
  assert.equal(enabled,false);
  assert.equal(help.title,'길드지원 OFF');
});
